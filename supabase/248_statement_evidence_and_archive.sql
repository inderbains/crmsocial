-- RealVolt 248: require original statement evidence before review, approval and period lock.
-- Optional documents no longer block archiving; existing paid, statement and trust guards are retained.
-- No data backfill and no change to any existing ledger, payout or approved reconciliation.
BEGIN;
ALTER TABLE public.office_reconciliation_reviews ADD COLUMN IF NOT EXISTS rv248_statement_id uuid REFERENCES public.office_bank_statements(id) ON DELETE RESTRICT;

-- Fix incorrect name binding in the earlier policy. Restrictive policies also guard against
-- any older permissive storage policy, without affecting other buckets.
DROP POLICY IF EXISTS office_statement_pdf_select ON storage.objects;
CREATE POLICY office_statement_pdf_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='office-bank-statements' AND EXISTS (SELECT 1 FROM public.office_bank_accounts a WHERE a.id::text=split_part(storage.objects.name,'/',2) AND a.brokerage_id::text=split_part(storage.objects.name,'/',1) AND public.is_brokerage_admin(a.brokerage_id)));
DROP POLICY IF EXISTS office_statement_pdf_insert ON storage.objects;
CREATE POLICY office_statement_pdf_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='office-bank-statements' AND EXISTS (SELECT 1 FROM public.office_bank_accounts a WHERE a.id::text=split_part(storage.objects.name,'/',2) AND a.brokerage_id::text=split_part(storage.objects.name,'/',1) AND public.is_brokerage_admin(a.brokerage_id)) AND storage.extension(storage.objects.name)='pdf');
DROP POLICY IF EXISTS rv248_statement_scope_read ON storage.objects;
CREATE POLICY rv248_statement_scope_read ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated,anon USING (bucket_id<>'office-bank-statements' OR (bucket_id='office-bank-statements' AND EXISTS (SELECT 1 FROM public.office_bank_accounts a WHERE a.id::text=split_part(storage.objects.name,'/',2) AND a.brokerage_id::text=split_part(storage.objects.name,'/',1) AND public.is_brokerage_admin(a.brokerage_id))));
DROP POLICY IF EXISTS rv248_statement_scope_insert ON storage.objects;
CREATE POLICY rv248_statement_scope_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated,anon WITH CHECK (bucket_id<>'office-bank-statements' OR (bucket_id='office-bank-statements' AND EXISTS (SELECT 1 FROM public.office_bank_accounts a WHERE a.id::text=split_part(storage.objects.name,'/',2) AND a.brokerage_id::text=split_part(storage.objects.name,'/',1) AND public.is_brokerage_admin(a.brokerage_id)) AND storage.extension(storage.objects.name)='pdf'));
DROP POLICY IF EXISTS rv248_statement_no_update ON storage.objects;
CREATE POLICY rv248_statement_no_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated,anon USING (bucket_id<>'office-bank-statements') WITH CHECK (bucket_id<>'office-bank-statements');
DROP POLICY IF EXISTS rv248_statement_no_delete ON storage.objects;
CREATE POLICY rv248_statement_no_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated,anon USING (bucket_id<>'office-bank-statements');

-- Internal guard. Only the existing security-definer reconciliation routines invoke this.
CREATE OR REPLACE FUNCTION public.rv248_assert_statement_evidence(p_id uuid,p_account uuid,p_brokerage uuid,p_period date,p_balance numeric)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF p_id IS NULL OR NOT EXISTS (
   SELECT 1 FROM public.office_bank_statements s
   JOIN storage.objects o ON o.bucket_id='office-bank-statements' AND o.name=s.storage_path
   WHERE s.id=p_id AND s.account_id=p_account AND s.brokerage_id=p_brokerage AND s.period_end=p_period
   AND split_part(s.storage_path,'/',1)=p_brokerage::text AND split_part(s.storage_path,'/',2)=p_account::text
   AND storage.extension(s.storage_path)='pdf'
   AND (p_balance IS NULL OR (s.status='Reviewed' AND s.statement_balance=p_balance))
 ) THEN RAISE EXCEPTION 'Upload and confirm the original PDF bank statement for this account and exact ending date; prepare the reconciliation again'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv248_assert_statement_evidence(uuid,uuid,uuid,date,numeric) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rv248_prepare_office_reconciliation(p_account uuid, p_period date, p_statement numeric,p_statement_id uuid,p_confirmed boolean,p_notes text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.office_bank_accounts;t record; rec_id uuid; adjusted numeric;begin
 select * into a from public.office_bank_accounts where id=p_account for update;
 if not found or not public.is_brokerage_admin(a.brokerage_id) then raise exception 'Brokerage admin permission required';end if;
 if p_period> (now() at time zone 'America/Vancouver')::date or p_period<a.opening_date or p_period is null or p_statement is null or abs(p_statement)>1000000000000 or p_statement<>round(p_statement,2) then raise exception 'Invalid statement or period';end if;
 if exists(select 1 from public.office_reconciliations where account_id=p_account and period_end>=p_period) then raise exception 'This period or a later period is already approved';end if;
 if exists(select 1 from public.office_periods where brokerage_id=a.brokerage_id and locked and period_end>=p_period) then raise exception 'Accounting period locked';end if;
 if p_confirmed IS DISTINCT FROM true then raise exception 'Confirm the ending balance against the original bank statement';end if;
 perform public.rv248_assert_statement_evidence(p_statement_id,p_account,a.brokerage_id,p_period,null);
 select * into t from public.office_reconciliation_totals(p_account,p_period);
 adjusted=round(p_statement+t.deposits_in_transit-t.outstanding_cheques,2);
 if t.unmatched_bank_count<>0 then raise exception '% statement lines require matching or a corresponding posted ledger entry',t.unmatched_bank_count;end if;
 if adjusted<>t.ledger_balance then raise exception 'Adjusted statement % differs from ledger %',adjusted,t.ledger_balance;end if;
 if a.kind='Trust' and (t.trust_liability_total is distinct from t.ledger_balance or t.negative_file_count<>0) then raise exception 'Trust ledger liabilities do not equal assets, or a trust file is negative';end if;
 update public.office_bank_statements set statement_balance=p_statement,status='Reviewed' where id=p_statement_id;
 insert into public.office_reconciliation_reviews(brokerage_id,account_id,period_end,statement_balance,adjusted_bank_balance,ledger_balance,deposits_in_transit,outstanding_cheques,trust_liability_total,prepared_by,notes,rv248_statement_id)
 values(a.brokerage_id,p_account,p_period,round(p_statement,2),adjusted,t.ledger_balance,t.deposits_in_transit,t.outstanding_cheques,t.trust_liability_total,public.rv_policy_user_uuid(),left(coalesce(p_notes,''),2000),p_statement_id)
 on conflict(account_id,period_end) do update set statement_balance=excluded.statement_balance,adjusted_bank_balance=excluded.adjusted_bank_balance,
 ledger_balance=excluded.ledger_balance,deposits_in_transit=excluded.deposits_in_transit,outstanding_cheques=excluded.outstanding_cheques,
 trust_liability_total=excluded.trust_liability_total,prepared_by=public.rv_policy_user_uuid(),prepared_at=now(),notes=excluded.notes,rv248_statement_id=excluded.rv248_statement_id,status='Prepared',reviewed_by=null,reviewed_at=null
 returning id into rec_id;
 return rec_id;
end $function$;
REVOKE ALL ON FUNCTION public.rv248_prepare_office_reconciliation(uuid,date,numeric,uuid,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv248_prepare_office_reconciliation(uuid,date,numeric,uuid,boolean,text) TO authenticated;
-- Older endpoints cannot bypass original-statement evidence or reviewer attestation.
REVOKE ALL ON FUNCTION public.prepare_office_reconciliation(uuid,date,numeric,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.approve_office_reconciliation(uuid) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.sign_off_reconciliation(uuid,date,numeric) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rv231_approve_office_reconciliation(p_review uuid, p_initials text, p_capacity text, p_attest boolean, p_solo_reason text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 PERFORM public.rv248_assert_statement_evidence(r.rv248_statement_id,r.account_id,r.brokerage_id,r.period_end,r.statement_balance);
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
END $function$;

CREATE OR REPLACE FUNCTION public.lock_office_period(period_day date)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare b uuid:=public.current_brokerage(); evidence_row record;begin
 if not public.is_brokerage_admin(b) then raise exception 'Admin access required';end if;
 perform 1 from public.office_bank_accounts where brokerage_id=b and active and opening_date<=period_day for update;
 if not exists(select 1 from public.office_bank_accounts where brokerage_id=b and active and opening_date<=period_day) or exists(select 1 from public.office_bank_accounts a where a.brokerage_id=b and a.active and a.opening_date<=period_day and not exists(select 1 from public.office_reconciliations r where r.account_id=a.id and r.period_end=period_day)) then raise exception 'Reconcile every active bank account at this date before locking';end if;
 for evidence_row in select a.id account_id,v.rv248_statement_id,v.statement_balance from public.office_bank_accounts a left join public.office_reconciliation_reviews v on v.account_id=a.id and v.period_end=period_day and v.status='Approved' where a.brokerage_id=b and a.active and a.opening_date<=period_day loop
  perform public.rv248_assert_statement_evidence(evidence_row.rv248_statement_id,evidence_row.account_id,b,period_day,evidence_row.statement_balance);
 end loop;
 insert into public.office_periods(brokerage_id,period_end,locked) values(b,period_day,true) on conflict(brokerage_id,period_end) do update set locked=true;end $function$;

-- Current lifecycle RPC preserved verbatim except the archive document predicate.
-- Separate archive triggers still require commission statement, required compliance and settled trust.
CREATE OR REPLACE FUNCTION public.rv_tx_action(p_deal uuid, p_action text, p_date date DEFAULT NULL::date, p_document uuid DEFAULT NULL::uuid, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare d public.deal_files; doc public.deal_documents; agent boolean; office boolean; today date:=(now() at time zone 'America/Vancouver')::date; v_requirement_label text; begin select * into d from public.deal_files where id=p_deal for update; if not found or d.brokerage_id is distinct from public.current_brokerage() or public.rv_policy_user_uuid() is null then raise exception 'File unavailable';end if; agent:=d.user_id=public.rv_policy_user_uuid();office:=public.can_review_deal(d.user_id);if not (agent or office) then raise exception 'File unavailable';end if; if p_document is not null then select * into doc from public.deal_documents where id=p_document and deal_id=d.id;if not found or lower(doc.name) not like '%.pdf' or not exists(select 1 from storage.objects o where o.bucket_id='transaction-files' and o.name=doc.path) then raise exception 'Select an uploaded PDF from this transaction';end if;end if; perform set_config('realvolt.lifecycle_rpc','yes',true); if p_action='seen' and office and d.review_status='Submitted' then if not exists(select 1 from public.rv_transaction_notifications n where n.deal_id=d.id and n.recipient_id=d.user_id and n.message='Back Office opened your file' and n.created_at>=d.updated_at) then perform public.rv_tx_notice(d,'agent','Back Office opened your file');end if; elsif p_action='reopen' and agent and d.kind='Sale' and d.review_status='Approved' and (d.rv_stage is null or d.rv_stage='Accepted offer') then update public.deal_files set review_status='Changes requested' where id=d.id; elsif p_action='firm' and agent and d.kind='Sale' and d.review_status in ('Draft','Submitted','Changes requested','Approved') and (d.rv_stage is null or d.rv_stage='Accepted offer') then if p_document is null or p_date is null or p_date>today or d.contract_date is null or p_date<d.contract_date or d.completion_date is null or d.completion_date<p_date or d.sale_price is null or d.sale_price<=0 or btrim(d.buyer_name)='' or btrim(d.seller_name)='' then raise exception 'Enter the signed subject removal PDF, actual firm date, contract/completion dates, buyer and seller names, and sale price';end if; if not exists(select 1 from public.transaction_reviewers r join public.brokerage_members m on m.user_id=r.admin_id and m.brokerage_id=d.brokerage_id and m.role='admin' where r.agent_id=d.user_id) and not public.rv228_can_queue_own_sale(d.user_id,d.brokerage_id) then raise exception 'No assigned reviewer';end if; if exists (select 1 from (values ('Signed subject removal / unconditional contract'),('Title search'),('Property Disclosure Statement (PDS)'),('Deposit cheque copy / deposit receipt'),('Trade record sheet'),(case when d.representation='listing' then 'Receipt of funds' else 'Sale report form' end)) needed(label) left join public.deal_requirements r on r.deal_id=d.id and r.label=needed.label where r.document_id is null or coalesce(r.rv_waived,false)) then raise exception 'Attach subject removal, title search, PDS, deposit cheque copy, trade record and the required seller/buyer document before marking the sale firm';end if; insert into public.deal_requirements(deal_id,label,document_id,verified) values(d.id,'Signed subject removal / unconditional contract',p_document,false) on conflict(deal_id,label) do update set document_id=excluded.document_id,verified=false; update public.deal_files set rv_stage='Sold',rv_firm_date=p_date,review_status='Submitted',rv_post_firm_details_confirmed=false where id=d.id; perform public.rv_tx_notice(d,'office','Firm sale submitted — verify subject removal'); elsif p_action in ('extend_subject','extend_completion','collapse') and agent and d.kind='Sale' and ((p_action in ('extend_subject','collapse') and (d.rv_stage is null or d.rv_stage='Accepted offer') and d.review_status in ('Draft','Submitted','Changes requested','Approved')) or (p_action='extend_completion' and d.rv_stage='Sold' and d.review_status='Approved')) then if p_action<>'collapse' and (p_document is null or p_date is null) then raise exception 'Upload and select the signed amendment PDF and revised date';end if; if p_action='extend_subject' and ((d.rv_stage is not null and d.rv_stage<>'Accepted offer') or d.contract_date is null or p_date<=coalesce(d.subject_date,d.contract_date) or (d.completion_date is not null and p_date>d.completion_date)) then raise exception 'Enter a later subject date before completion';end if; if p_action='extend_completion' and p_date<=coalesce(d.completion_date,d.contract_date) then raise exception 'Enter a later completion date';end if; if p_action<>'collapse' then v_requirement_label:=case p_action when 'extend_subject' then 'Subject extension' else 'Completion extension' end||' — '||p_document::text; insert into public.deal_requirements(deal_id,label,document_id,rv_phase,rv_required) values(d.id,v_requirement_label,p_document,case when p_action='extend_completion' then 'completion' else 'firm' end,true) on conflict do nothing;end if; update public.deal_files set subject_date=case when p_action='extend_subject' then p_date else subject_date end,completion_date=case when p_action='extend_completion' then p_date else completion_date end,rv_stage=case when p_action='collapse' then 'Collapsed' else rv_stage end,review_status='Submitted' where id=d.id; if p_action='collapse' then insert into public.transaction_audit_events(deal_id,actor_id,action,new_values) values(d.id,public.rv_policy_user_uuid(),'Offer collapsed',jsonb_build_object('stage','Collapsed','no_document_required',true)); perform public.rv_tx_notice(d,'office','Offer collapsed — file closed');elsif p_action='extend_subject' then insert into public.transaction_audit_events(deal_id,actor_id,action,new_values) values(d.id,public.rv_policy_user_uuid(),'Subject date extended',jsonb_build_object('subject_date',p_date,'document_id',p_document)); perform public.rv_tx_notice(d,'office','Subject extension submitted — review revised date');end if; elsif p_action in ('terminate','extend_listing') and agent and d.kind='Listing' and d.review_status='Approved' then if p_document is null or p_date is null or (p_action='terminate' and (btrim(p_note)='' or p_date>today)) then raise exception 'Select signed PDF, date and termination reason where applicable';end if; if exists(select 1 from public.deal_files s where s.parent_listing_id=d.id and s.rv_stage is distinct from 'Collapsed') then raise exception 'Resolve linked sale before amending listing';end if; if p_action='extend_listing' and (p_date<=today or exists(select 1 from public.listing_terms t where t.deal_id=d.id and (t.termination_date is not null or t.expiry_date>=p_date))) then raise exception 'Choose a later expiry date for an unterminated listing';end if; insert into public.deal_requirements(deal_id,label,document_id) values(d.id,(case when p_action='terminate' then 'Termination' else 'Listing extension' end)||' — '||p_document::text,p_document) on conflict do nothing; if p_action='terminate' then update public.listing_terms set termination_date=p_date,termination_reason=p_note where deal_id=d.id;else update public.listing_terms set expiry_date=p_date where deal_id=d.id;end if; update public.deal_files set review_status='Submitted' where id=d.id; elsif p_action='complete' and office and d.rv_stage='Sold' and d.review_status='Approved' then if not d.rv_post_firm_details_confirmed or d.buyer_lawyer_id is null or d.seller_lawyer_id is null then raise exception 'Save and confirm both lawyer contacts, commission and deposit details after firm sale before legal completion'; end if; if p_document is null or p_date is null or p_date>today or p_date<d.rv_firm_date then raise exception 'Select lawyer completion letter PDF and actual completion date';end if; update public.deal_files set rv_stage='Completed',rv_completed_date=p_date,rv_completion_letter=p_document where id=d.id; perform public.rv_tx_notice(d,'agent','Legal completion confirmed'); elsif p_action='funds' and office and d.rv_stage='Completed' then if btrim(p_note)='' then raise exception 'Record verified receipt / bank reference';end if; update public.deal_files set rv_funds_verified=true where id=d.id; insert into public.transaction_audit_events(deal_id,actor_id,action,new_values) values(d.id,public.rv_policy_user_uuid(),'Commission funds verified',jsonb_build_object('reference',p_note)); elsif p_action='missing' and office and d.review_status in ('Submitted','Approved') then if btrim(p_note)='' then raise exception 'Enter missing documents';end if;perform public.rv_tx_notice(d,'agent','Documents required: '||p_note); elsif p_action='archive' and office and d.rv_stage='Completed' then if not exists(select 1 from public.agent_payouts where deal_id=d.id and status='Paid') or exists(select 1 from public.deal_requirements where deal_id=d.id and rv_required and not rv_waived and (not verified or document_id is null)) then raise exception 'Verify final documents and record agent payment first';end if; update public.deal_files set rv_stage='Archived' where id=d.id; else raise exception 'Action is not available for this file or role';end if; perform set_config('realvolt.lifecycle_rpc','no',true); end $function$;
COMMIT;

