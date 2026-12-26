-- RealVolt 231: repair PDF statement imports and add explicit, audited
-- managing-broker review for the sole brokerage administrator.
-- Apply after 025, 027, 028, 219–226. No existing transaction, payment or
-- bank line is changed. The older two-administrator RPC remains compatible.
BEGIN;

create or replace function public.import_office_statement_rows(p_statement uuid,p_rows jsonb)
returns integer language plpgsql security definer set search_path='' as $$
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
   insert into public.office_bank_lines(brokerage_id,account_id,entry_date,description,amount,fingerprint)
   values(s.brokerage_id,s.account_id,d,v_description||case when v_ref<>'' then ' · Ref: '||v_ref else '' end,v_amount,v_fingerprint)
   on conflict(account_id,fingerprint) do nothing;
   if found then count_imported=count_imported+1;
   elsif not exists(select 1 from public.office_bank_lines l where l.account_id=s.account_id
     and l.fingerprint=v_fingerprint and l.entry_date=d and l.amount=v_amount
     and l.description=v_description||case when v_ref<>'' then ' · Ref: '||v_ref else '' end)
   then raise exception 'Statement row % was already imported with different details. Review the existing bank line rather than overwriting it',indexnum;
   end if;
 end loop;
 return count_imported;
end $$;
revoke all on function public.import_office_statement_rows(uuid,jsonb) from public,anon;
grant execute on function public.import_office_statement_rows(uuid,jsonb) to authenticated;


ALTER TABLE public.office_reconciliation_reviews
 ADD COLUMN IF NOT EXISTS rv231_review_initials text,
 ADD COLUMN IF NOT EXISTS rv231_review_capacity text,
 ADD COLUMN IF NOT EXISTS rv231_review_mode text,
 ADD COLUMN IF NOT EXISTS rv231_review_reason text;

-- This authenticated RPC does not bypass the balance, trust or period
-- checks. A same-user approval is exceptional: a sole admin must explicitly
-- attest their authorized capacity and review and supply initials/reason.
-- With multiple administrators, a second administrator is still required.
CREATE OR REPLACE FUNCTION public.rv231_approve_office_reconciliation(
 p_review uuid,p_initials text,p_capacity text,p_attest boolean,p_solo_reason text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.office_reconciliation_reviews; a public.office_bank_accounts; t record;
 actor uuid:=auth.uid(); initials text:=btrim(coalesce(p_initials,''));
 reason text:=btrim(coalesce(p_solo_reason,'')); solo boolean; admin_count bigint;
BEGIN
 SELECT * INTO r FROM public.office_reconciliation_reviews WHERE id=p_review FOR UPDATE;
 IF actor IS NULL OR NOT FOUND OR r.status<>'Prepared' OR NOT public.is_brokerage_admin(r.brokerage_id)
   THEN RAISE EXCEPTION 'Prepared reconciliation and brokerage admin role required'; END IF;
 IF p_attest IS DISTINCT FROM true OR p_capacity IS NULL OR p_capacity NOT IN ('Managing broker','Managing broker designate')
   OR initials !~ '^[[:alpha:]][[:alpha:]. -]{0,19}$'
   THEN RAISE EXCEPTION 'Confirm authorized managing-broker review and enter your initials'; END IF;
 solo:=r.prepared_by=actor;
 IF solo THEN
   SELECT count(*) INTO admin_count FROM public.brokerage_members m WHERE m.brokerage_id=r.brokerage_id AND m.role='admin';
   IF admin_count<>1 OR NOT EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.brokerage_id=r.brokerage_id AND m.role='admin' AND m.user_id=actor)
     THEN RAISE EXCEPTION 'Approval requires a second authorized brokerage administrator'; END IF;
   IF length(reason) NOT BETWEEN 10 AND 500 THEN RAISE EXCEPTION 'Document the reason for sole-administrator review (10–500 characters)'; END IF;
 END IF;
 SELECT * INTO a FROM public.office_bank_accounts WHERE id=r.account_id FOR UPDATE;
 IF NOT FOUND OR a.brokerage_id<>r.brokerage_id THEN RAISE EXCEPTION 'Account brokerage mismatch'; END IF;
 IF EXISTS(SELECT 1 FROM public.office_reconciliations WHERE account_id=r.account_id AND period_end>=r.period_end)
   THEN RAISE EXCEPTION 'Reconciliation already approved'; END IF;
 IF EXISTS(SELECT 1 FROM public.office_periods WHERE brokerage_id=r.brokerage_id AND locked AND period_end>=r.period_end)
   THEN RAISE EXCEPTION 'Accounting period locked'; END IF;
 SELECT * INTO t FROM public.office_reconciliation_totals(r.account_id,r.period_end);
 IF t.unmatched_bank_count<>0 OR round(r.statement_balance+t.deposits_in_transit-t.outstanding_cheques,2)<>t.ledger_balance
   OR t.ledger_balance<>r.ledger_balance OR t.deposits_in_transit<>r.deposits_in_transit OR t.outstanding_cheques<>r.outstanding_cheques
   OR t.ledger_balance<>r.adjusted_bank_balance OR (a.kind='Trust' AND
     (t.trust_liability_total IS DISTINCT FROM t.ledger_balance OR t.trust_liability_total IS DISTINCT FROM r.trust_liability_total OR t.negative_file_count<>0))
 THEN RAISE EXCEPTION 'Underlying ledger or bank lines changed. Prepare the reconciliation again'; END IF;
 UPDATE public.office_reconciliation_reviews
 SET status='Approved',reviewed_by=actor,reviewed_at=now(),rv231_review_initials=initials,
     rv231_review_capacity=p_capacity,rv231_review_mode=CASE WHEN solo THEN 'Sole administrator' ELSE 'Second administrator' END,
     rv231_review_reason=CASE WHEN solo THEN reason ELSE NULL END
 WHERE id=p_review;
 INSERT INTO public.office_reconciliations(brokerage_id,account_id,period_end,statement_balance,ledger_balance,trust_file_total,signed_by)
 VALUES(r.brokerage_id,r.account_id,r.period_end,r.statement_balance,t.ledger_balance,t.trust_liability_total,actor);
END $$;
REVOKE ALL ON FUNCTION public.rv231_approve_office_reconciliation(uuid,text,text,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv231_approve_office_reconciliation(uuid,text,text,boolean,text) TO authenticated;
-- Provide the same role/identity check to the approval UI. Never expose
-- another brokerage's user list; the server rechecks again on submission.
CREATE OR REPLACE FUNCTION public.rv231_reconciliation_approval_context(p_account uuid)
RETURNS TABLE(actor_id uuid,sole_admin boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.office_bank_accounts; actor uuid:=auth.uid();
BEGIN
 SELECT * INTO a FROM public.office_bank_accounts WHERE id=p_account;
 IF actor IS NULL OR NOT FOUND OR NOT public.is_brokerage_admin(a.brokerage_id) THEN
   RAISE EXCEPTION 'Brokerage admin permission required';
 END IF;
 RETURN QUERY SELECT actor, (SELECT count(*)=1 FROM public.brokerage_members m WHERE m.brokerage_id=a.brokerage_id AND m.role='admin')
   AND EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.brokerage_id=a.brokerage_id AND m.role='admin' AND m.user_id=actor);
END $$;
REVOKE ALL ON FUNCTION public.rv231_reconciliation_approval_context(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv231_reconciliation_approval_context(uuid) TO authenticated;
COMMIT;
