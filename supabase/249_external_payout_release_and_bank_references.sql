-- RealVolt 249: enforce release approval on external-deposit payouts and retain bank references.
-- Existing historical records, amounts and fingerprints are not rewritten.
BEGIN;
ALTER TABLE public.office_bank_lines ADD COLUMN IF NOT EXISTS reference text NOT NULL DEFAULT '';

CREATE OR REPLACE FUNCTION public.import_office_statement_rows(p_statement uuid, p_rows jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.office_bank_statements; a public.office_bank_accounts;
 rowitem jsonb; indexnum integer; d date; v_amount numeric; v_description text; v_ref text;
 v_fingerprint text; count_imported integer:=0; rowcount integer;
begin
 select * into s from public.office_bank_statements where id=p_statement for update;
 if not found or not public.is_brokerage_admin(s.brokerage_id) then raise exception 'Authorized brokerage statement required';end if;
 select * into a from public.office_bank_accounts where id=s.account_id;
 if a.brokerage_id is distinct from s.brokerage_id then raise exception 'Account / brokerage mismatch';end if;
 if exists(select 1 from public.office_reconciliations where account_id=s.account_id and period_end>=s.period_end)
    or exists(select 1 from public.office_periods where brokerage_id=s.brokerage_id and locked and period_end>=s.period_end)
 then raise exception 'The statement period is already reconciled or locked';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'Rows must be an array';end if;
 rowcount=jsonb_array_length(p_rows);
 if rowcount>2000 then raise exception 'Maximum 2000 statement rows per import';end if;
 for rowitem in select value from jsonb_array_elements(p_rows) loop
   if jsonb_typeof(rowitem)<>'object' then raise exception 'Bad bank statement row';end if;
   indexnum=(rowitem->>'source_index')::integer;
   if indexnum is null or indexnum<0 or indexnum>=2000 then raise exception 'Invalid original statement row number';end if;
   d=(rowitem->>'date')::date;
   v_amount=round((rowitem->>'amount')::numeric,2);
   v_description=trim(coalesce(rowitem->>'description',''));
   v_ref=trim(coalesce(rowitem->>'reference',''));
   if d is null or v_amount is null or d<a.opening_date or d>s.period_end or d>(now() at time zone 'America/Vancouver')::date or v_amount=0 or abs(v_amount)>1000000000000
      or length(v_description) not between 1 and 500 or length(v_ref)>100
   then raise exception 'Invalid statement line %',indexnum;end if;
   v_fingerprint='pdf:'||p_statement::text||':'||indexnum::text;
   insert into public.office_bank_lines(brokerage_id,account_id,entry_date,description,amount,fingerprint,reference)
   values(s.brokerage_id,s.account_id,d,v_description||case when v_ref<>'' then ' · Ref: '||v_ref else '' end,v_amount,v_fingerprint,v_ref)
   on conflict(account_id,fingerprint) do nothing;
   if found then count_imported=count_imported+1;
   elsif not exists(select 1 from public.office_bank_lines l where l.account_id=s.account_id
     and l.fingerprint=v_fingerprint and l.entry_date=d and l.amount=v_amount
     and l.description=v_description||case when v_ref<>'' then ' · Ref: '||v_ref else '' end)
   then raise exception 'Statement row % was already imported with different details. Review the existing bank line rather than overwriting it',indexnum;
   end if;
 end loop;
 return count_imported;
end $function$
;
CREATE OR REPLACE FUNCTION public.add_office_bank_line(p_account uuid, p_day date, p_description text, p_amount numeric, p_reference text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.office_bank_accounts; rid uuid;begin
 select * into a from public.office_bank_accounts where id=p_account;
 if not found or not public.is_brokerage_admin(a.brokerage_id) then raise exception 'Brokerage admin permission required';end if;
 if p_day<a.opening_date or p_day>(now() at time zone 'America/Vancouver')::date or trim(coalesce(p_description,''))='' or round(p_amount,2)=0 or p_amount is null or abs(p_amount)>1000000000000 then raise exception 'Invalid bank statement line';end if;
 insert into public.office_bank_lines(brokerage_id,account_id,entry_date,description,amount,fingerprint,reference)
 values(a.brokerage_id,p_account,p_day,trim(p_description)||case when trim(coalesce(p_reference,''))<>'' then ' · Ref: '||trim(p_reference) else '' end,round(p_amount,2),'manual:'||gen_random_uuid()::text,trim(coalesce(p_reference,'')))
 returning id into rid;
 return rid;
end $function$
;

-- Backstop every transition to Paid for an externally held deposit, including legacy
-- operating-account payouts and EFT/cheque settlement. The failing transaction rolls
-- back any ledger posting attempted in the same RPC.
CREATE OR REPLACE FUNCTION public.rv249_guard_external_payout_release()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.status IS DISTINCT FROM 'Paid' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND OLD.status='Paid' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=NEW.deal_id AND d.brokerage_id=NEW.brokerage_id AND d.deposit_holder='other_brokerage') THEN
   IF TG_OP='INSERT' THEN RAISE EXCEPTION 'Authorize and approve commission release before recording agent payment'; END IF;
   IF OLD.status IS DISTINCT FROM 'Authorized' OR NOT coalesce((public.rv_release_gate_status(OLD.id)->>'approved')::boolean,false)
   THEN RAISE EXCEPTION 'Review and approve all required compliance documents before commission release'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv249_guard_external_payout_release() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv249_external_payout_release ON public.agent_payouts;
CREATE TRIGGER rv249_external_payout_release BEFORE INSERT OR UPDATE OF status ON public.agent_payouts FOR EACH ROW EXECUTE FUNCTION public.rv249_guard_external_payout_release();
COMMIT;
