-- GENERATED from migrations 219–224. Do not edit this bundle directly.
-- STAGING FIRST. Back up the database before applying to the live project.
-- One transaction: an error rolls back the entire 219–224 schema upgrade.
BEGIN;
DO $preflight$
DECLARE prerequisite text;
BEGIN
 FOREACH prerequisite IN ARRAY ARRAY[
  'public.rv108_admin(uuid)',
  'public.rv108_receipt(public.deal_files)',
  'public.rv108_expected(public.deal_files)',
  'public.rv_release_gate_status(uuid)',
  'public.rv_tx_action(uuid,text,date,uuid,text)',
  'public.authorize_agent_payout(uuid,date)',
  'public.post_office_entry(uuid,uuid,date,text,numeric,text,uuid)',
  'public.audit_office_change()',
  'public.accrue_agent_fees_through(uuid,date)'
 ] LOOP
  IF to_regprocedure(prerequisite) IS NULL THEN
   RAISE EXCEPTION 'RealVolt prerequisite missing: %. Stop; verify earlier migrations.', prerequisite;
  END IF;
 END LOOP;
 IF to_regclass('public.office_eft_instructions') IS NULL
  OR to_regclass('public.rv_commission_release_approvals') IS NULL
  OR to_regclass('public.closing_deliveries') IS NULL THEN
   RAISE EXCEPTION 'Earlier accounting, compliance or closing mail migrations missing. Stop; review prerequisites.';
 END IF;
 IF EXISTS (
   SELECT 1 FROM unnest(ARRAY['rv105_receipt_ledger_id','rv108_commission_receipt_id','rv108_general_credit_id','rv_deleted_at','rv_post_firm_details_confirmed']) AS x(col)
   WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='deal_files' AND column_name=x.col)
 ) THEN RAISE EXCEPTION 'Required transaction lifecycle or Trust receipt columns missing. Stop; review prerequisites.'; END IF;
END $preflight$;

-- ===== 219_closing_document_versions.sql =====
-- Run after 218, on staging first. Accepted closing emails are not rewritten.

CREATE TABLE IF NOT EXISTS public.rv219_closing_pdf_versions (
 deal_id uuid NOT NULL REFERENCES public.deal_files(id),
 side text NOT NULL CHECK (side IN ('buyer','seller')),
 kind text NOT NULL CHECK (kind IN ('cir','letter')),
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 version integer NOT NULL CHECK (version>0),
 document_id uuid NOT NULL UNIQUE REFERENCES public.deal_documents(id),
 PRIMARY KEY(deal_id,side,kind,digest),
 UNIQUE(deal_id,side,kind,version)
);
ALTER TABLE public.rv219_closing_pdf_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv219_closing_pdf_versions FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.rv219_register_closing_pdf(p_deal uuid,p_actor uuid,p_request text,p_kind text,p_digest text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; delivery public.closing_deliveries; file_path text; title text; doc uuid; v integer;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR d.kind<>'Sale' OR d.rv_stage NOT IN ('Sold','Completed') OR d.review_status<>'Approved' OR d.rv_deleted_at IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM public.brokerage_members m JOIN public.brokerage_members o ON m.brokerage_id=o.brokerage_id
 JOIN public.transaction_reviewers r ON r.admin_id=m.user_id AND r.agent_id=o.user_id
 WHERE m.brokerage_id=d.brokerage_id AND m.user_id=p_actor AND m.role='admin' AND o.user_id=d.user_id)
 THEN RAISE EXCEPTION 'Authorized approved sale required'; END IF;
 SELECT * INTO delivery FROM public.closing_deliveries WHERE request_key=p_request AND deal_id=d.id AND brokerage_id=d.brokerage_id AND status='accepted' AND created_by=p_actor;
 IF NOT FOUND OR delivery.side NOT IN ('buyer','seller') OR p_kind NOT IN ('cir','letter') OR p_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Accepted reviewed packet required'; END IF;
 file_path:='rv-system/'||d.id||'/closing/'||delivery.side||'/'||p_kind||'/'||p_digest||'.pdf';
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='transaction-files' AND name=file_path) THEN RAISE EXCEPTION 'Generated PDF missing'; END IF;
 SELECT document_id INTO doc FROM public.rv219_closing_pdf_versions WHERE deal_id=d.id AND side=delivery.side AND kind=p_kind AND digest=p_digest;
 IF doc IS NOT NULL THEN RETURN doc; END IF;
 SELECT coalesce(max(version),0)+1 INTO v FROM public.rv219_closing_pdf_versions WHERE deal_id=d.id AND side=delivery.side AND kind=p_kind;
 title:=CASE WHEN p_kind='cir' THEN 'Commission Instruction Report' ELSE 'Letter to Complete' END||' - '||initcap(delivery.side)||' - V'||v||'.pdf';
 INSERT INTO public.deal_documents(deal_id,name,path) VALUES(d.id,title,file_path) RETURNING id INTO doc;
 INSERT INTO public.rv219_closing_pdf_versions(deal_id,side,kind,digest,version,document_id) VALUES(d.id,delivery.side,p_kind,p_digest,v,doc);
 -- Retain earlier files; the optional CIR checklist points at the newest issued version.
 IF p_kind='cir' THEN
  INSERT INTO public.deal_requirements(deal_id,label,document_id,verified,rv_phase,rv_required)
  VALUES(d.id,'Commission Instruction Report — CIR (PDF)',doc,false,'completion',false)
  ON CONFLICT(deal_id,label) DO UPDATE SET document_id=EXCLUDED.document_id,verified=false,rv_waived=false,rv_waiver_reason='',rv_verified_by=NULL,rv_verified_at=NULL;
 END IF;
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values)
 VALUES(d.id,p_actor,'Accepted closing PDF filed',jsonb_build_object('document_id',doc,'side',delivery.side,'recipient',delivery.recipient_email,'version',v,'request_key',p_request));
 RETURN doc;
END $$;
REVOKE ALL ON FUNCTION public.rv219_register_closing_pdf(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv219_register_closing_pdf(uuid,uuid,text,text,text) TO service_role;

-- ===== 220_commission_controls.sql =====
-- Accounting upgrade: do not infer registration, invent fees or alter paid payouts.
-- Apply after 219 and payroll/EFT migration 029.

ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv220_gst_status text NOT NULL DEFAULT 'Unconfirmed'
 CHECK(rv220_gst_status IN ('Unconfirmed','Registered','Not registered'));
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv220_deal_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK(rv220_deal_fee>=0);
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv220_deal_fee_gst_rate numeric(5,2) NOT NULL DEFAULT 5 CHECK(rv220_deal_fee_gst_rate BETWEEN 0 AND 100);
ALTER TABLE public.agent_deal_charges ADD COLUMN IF NOT EXISTS rv220_plan_fee boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS rv220_one_plan_fee ON public.agent_deal_charges(deal_id) WHERE rv220_plan_fee;

CREATE OR REPLACE FUNCTION public.rv220_calculate_allocation(p_deal uuid,p_reauthorize boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; a public.office_agents; gross numeric; tax numeric; fee public.agent_deal_charges;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(d.brokerage_id) OR d.kind<>'Sale' OR d.rv_deleted_at IS NOT NULL
 OR d.review_status NOT IN ('Submitted','Approved') OR d.rv_stage NOT IN ('Sold','Completed') THEN RAISE EXCEPTION 'Firm sale and brokerage admin required'; END IF;
 IF NOT p_reauthorize AND EXISTS(SELECT 1 FROM public.agent_payouts WHERE deal_id=d.id) THEN RAISE EXCEPTION 'Payout already authorized. Use the unpaid authorization adjustment.'; END IF;
 IF EXISTS(SELECT 1 FROM public.office_periods WHERE brokerage_id=d.brokerage_id AND locked AND period_end>=coalesce(d.rv_completed_date,d.completion_date)) THEN RAISE EXCEPTION 'Financial period is locked'; END IF;
 SELECT * INTO a FROM public.office_agents WHERE user_id=d.user_id AND brokerage_id=d.brokerage_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent profile not linked'; END IF;
 IF a.rv220_gst_status='Unconfirmed' THEN RAISE EXCEPTION 'Confirm the agent GST registration in Agent Management → Edit profile before calculating'; END IF;
 IF a.rv220_gst_status='Registered' AND (btrim(a.gst_number)='' OR a.commission_gst_rate<=0) THEN RAISE EXCEPTION 'Registered agent needs a confirmed GST number and positive applicable rate'; END IF;
 gross:=round((CASE WHEN d.representation='listing' THEN d.listing_commission ELSE d.selling_commission END)*a.agent_split/100,2);
 tax:=CASE WHEN a.rv220_gst_status='Registered' THEN round(gross*a.commission_gst_rate/100,2) ELSE 0 END;
 INSERT INTO public.agent_commission_allocations(deal_id,commission_before_gst,commission_gst,notes)
 VALUES(d.id,gross,tax,'Agent share '||a.agent_split||'%; GST status: '||a.rv220_gst_status)
 ON CONFLICT(deal_id) DO UPDATE SET commission_before_gst=EXCLUDED.commission_before_gst,commission_gst=EXCLUDED.commission_gst;
 -- Preserve an explicitly recorded fee and prevent adding another automatic one.
 SELECT * INTO fee FROM public.agent_deal_charges WHERE deal_id=d.id AND rv220_plan_fee FOR UPDATE;
 IF fee.id IS NOT NULL THEN
  IF a.rv220_deal_fee=0 THEN
   DELETE FROM public.agent_deal_charges WHERE id=fee.id;
  ELSE
   UPDATE public.agent_deal_charges SET amount=a.rv220_deal_fee,gst=round(a.rv220_deal_fee*a.rv220_deal_fee_gst_rate/100,2) WHERE id=fee.id;
  END IF;
 ELSIF a.rv220_deal_fee>0 AND NOT EXISTS(SELECT 1 FROM public.agent_deal_charges WHERE deal_id=d.id AND (category||' '||description) ~* '(deal|transaction)[ _-]*fee') THEN
  INSERT INTO public.agent_deal_charges(deal_id,category,description,amount,gst,rv220_plan_fee)
  VALUES(d.id,'Office fee','Deal fee — saved agent plan',a.rv220_deal_fee,round(a.rv220_deal_fee*a.rv220_deal_fee_gst_rate/100,2),true);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv220_calculate_allocation(uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.apply_agent_split(deal uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN PERFORM public.rv220_calculate_allocation(deal,false); END $$;
REVOKE ALL ON FUNCTION public.apply_agent_split(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_agent_split(uuid) TO authenticated;

-- Keep the original authorization procedure, including bill reservation and guards.
-- The wrapper recalculates current allocations/plan charges immediately before reserving.
DO $$ BEGIN
 IF to_regprocedure('public.rv220_legacy_authorize_payout(uuid,date)') IS NULL THEN
  ALTER FUNCTION public.authorize_agent_payout(uuid,date) RENAME TO rv220_legacy_authorize_payout;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv220_legacy_authorize_payout(uuid,date) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.authorize_agent_payout(deal uuid,through_month date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(d.brokerage_id) OR d.kind<>'Sale' OR d.review_status<>'Approved' OR d.rv_stage<>'Completed'
 OR d.rv_funds_verified IS NOT TRUE OR d.rv_completion_letter IS NULL OR d.rv_completed_date IS NULL THEN
  RAISE EXCEPTION 'Approved legal completion and actual commission receipt required'; END IF;
 PERFORM public.rv220_calculate_allocation(deal,false);
 RETURN public.rv220_legacy_authorize_payout(deal,through_month);
END $$;
REVOKE ALL ON FUNCTION public.authorize_agent_payout(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authorize_agent_payout(uuid,date) TO authenticated;

-- Update the existing unpaid authorization in place, retaining cheque numbers,
-- reserved monthly bills and the prior authorization in the audit history.
CREATE OR REPLACE FUNCTION public.rv220_reauthorize_unpaid(p_payout uuid,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.agent_payouts; d public.deal_files; a public.agent_commission_allocations; plan public.office_agents; ded numeric;
BEGIN
 SELECT * INTO p FROM public.agent_payouts WHERE id=p_payout;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payout unavailable'; END IF;
 SELECT * INTO d FROM public.deal_files WHERE id=p.deal_id FOR UPDATE;
 SELECT * INTO p FROM public.agent_payouts WHERE id=p_payout FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR p.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(p.brokerage_id) OR p.status<>'Authorized' OR p.ledger_id IS NOT NULL OR p.paid_date IS NOT NULL
 OR d.brokerage_id<>p.brokerage_id OR d.rv_stage<>'Completed' OR d.review_status<>'Approved' OR d.rv_funds_verified IS NOT TRUE
 OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 4 AND 500 THEN RAISE EXCEPTION 'Unpaid authorization, completed file and documented reason required'; END IF;
 IF EXISTS(SELECT 1 FROM public.office_cheques WHERE payout_id=p.id AND status<>'Voided')
 OR EXISTS(SELECT 1 FROM public.office_eft_instructions WHERE payout_id=p.id AND status<>'Cancelled') THEN RAISE EXCEPTION 'Void any prepared cheque and cancel any unsubmitted EFT instruction before recalculating. Issued payments cannot be changed.'; END IF;
 PERFORM public.rv220_calculate_allocation(d.id,true);
 SELECT * INTO a FROM public.agent_commission_allocations WHERE deal_id=d.id;
 SELECT * INTO plan FROM public.office_agents WHERE id=p.profile_id AND brokerage_id=p.brokerage_id AND user_id=d.user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent profile no longer matches payout'; END IF;
 SELECT coalesce(sum(amount+gst),0) INTO ded FROM public.agent_deal_charges WHERE deal_id=d.id;
 IF a.commission_before_gst+a.commission_gst<ded THEN RAISE EXCEPTION 'Deductions exceed commission'; END IF;
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values)
 VALUES(d.id,auth.uid(),'Unpaid commission reauthorized',jsonb_build_object('reason',btrim(p_reason),'prior_payout',to_jsonb(p)));
 DELETE FROM public.rv_commission_release_approvals WHERE payout_id=p.id;
 UPDATE public.agent_payouts SET gross=a.commission_before_gst,gst=a.commission_gst,deductions=ded,
 net=a.commission_before_gst+a.commission_gst-ded,authorized_by=auth.uid(),
 snapshot=jsonb_build_object('allocation',to_jsonb(a),'plan',to_jsonb(plan),
 'charges',(SELECT coalesce(jsonb_agg(c),'[]'::jsonb) FROM public.agent_deal_charges c WHERE c.deal_id=d.id),
 'monthly_bills','[]'::jsonb,'reserved_monthly_bills',coalesce(p.snapshot->'reserved_monthly_bills',p.snapshot->'monthly_bills','[]'::jsonb),'reauthorization_reason',btrim(p_reason))
 WHERE id=p.id;
END $$;
REVOKE ALL ON FUNCTION public.rv220_reauthorize_unpaid(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv220_reauthorize_unpaid(uuid,text) TO authenticated;

-- ===== 221_completion_letter_review.sql =====
-- A reviewer can confirm actual legal completion and verify the actual retained
-- lawyer letter in a single atomic step. No bypass of existing lifecycle guards.

CREATE OR REPLACE FUNCTION public.rv221_complete_with_review(p_deal uuid,p_date date,p_document uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; f public.deal_documents;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(d.brokerage_id) OR NOT public.can_review_deal(d.user_id) OR d.rv_deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Assigned brokerage reviewer required'; END IF;
 SELECT * INTO f FROM public.deal_documents WHERE id=p_document AND deal_id=d.id;
 IF NOT FOUND OR f.name !~* '\.pdf$' OR f.name ~* '^(Letter[_ .-]*to[_ .-]*Complete|Commission[_ .-]*Instruction|Internal[_ .-]*Commission|Brokerage[_ .-]*Completion)'
 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='transaction-files' AND name=f.path)
 THEN RAISE EXCEPTION 'Select the actual received lawyer completion letter PDF, not a generated closing instruction'; END IF;
 PERFORM public.rv_tx_action(p_deal,'complete',p_date,p_document,'Reviewer confirmed received letter');
 INSERT INTO public.deal_requirements(deal_id,label,document_id,verified,rv_phase,rv_required)
 VALUES(d.id,'Lawyer completion letter',p_document,true,'completion',true)
 ON CONFLICT(deal_id,label) DO UPDATE SET document_id=EXCLUDED.document_id,verified=true,rv_waived=false,rv_waiver_reason='';
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values) VALUES(d.id,auth.uid(),'Lawyer completion letter reviewed',jsonb_build_object('document_id',p_document));
END $$;
REVOKE ALL ON FUNCTION public.rv221_complete_with_review(uuid,date,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv221_complete_with_review(uuid,date,uuid) TO authenticated;

-- ===== 222_bank_entry_evidence.sql =====
-- Optional private evidence for existing bank ledger entries; no new money posted.

CREATE TABLE IF NOT EXISTS public.rv222_bank_evidence(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ledger_id uuid NOT NULL REFERENCES public.office_ledger(id),
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id),
 account_id uuid NOT NULL REFERENCES public.office_bank_accounts(id),
 file_name text NOT NULL CHECK(length(file_name) BETWEEN 1 AND 200),
 storage_path text NOT NULL UNIQUE,
 created_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv222_bank_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv222_bank_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.rv222_bank_evidence TO authenticated;
DROP POLICY IF EXISTS rv222_evidence_read ON public.rv222_bank_evidence;
CREATE POLICY rv222_evidence_read ON public.rv222_bank_evidence FOR SELECT TO authenticated USING(brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('rv-bank-evidence','rv-bank-evidence',false,10485760,ARRAY['application/pdf','image/png','image/jpeg'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
-- Parse prefix by text, never cast untrusted path parts to UUID.
CREATE OR REPLACE FUNCTION public.rv222_evidence_path_allowed(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.office_ledger l WHERE l.brokerage_id=public.current_brokerage()
 AND public.is_brokerage_admin(l.brokerage_id) AND split_part(p_name,'/',1)=l.brokerage_id::text
 AND split_part(p_name,'/',2)=l.account_id::text AND split_part(p_name,'/',3)=l.id::text
 AND split_part(p_name,'/',4)<>'' AND split_part(p_name,'/',5)='')
$$;
REVOKE ALL ON FUNCTION public.rv222_evidence_path_allowed(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv222_evidence_path_allowed(text) TO authenticated,anon;
DROP POLICY IF EXISTS rv222_storage_boundary ON storage.objects;
CREATE POLICY rv222_storage_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
USING(bucket_id<>'rv-bank-evidence' OR (auth.uid() IS NOT NULL AND public.rv222_evidence_path_allowed(name)))
WITH CHECK(bucket_id<>'rv-bank-evidence' OR (auth.uid() IS NOT NULL AND public.rv222_evidence_path_allowed(name)));
DROP POLICY IF EXISTS rv222_storage_add ON storage.objects;
CREATE POLICY rv222_storage_add ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='rv-bank-evidence' AND public.rv222_evidence_path_allowed(name));
DROP POLICY IF EXISTS rv222_storage_read ON storage.objects;
CREATE POLICY rv222_storage_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='rv-bank-evidence' AND public.rv222_evidence_path_allowed(name));
DROP POLICY IF EXISTS rv222_storage_no_overwrite ON storage.objects;
CREATE POLICY rv222_storage_no_overwrite ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(bucket_id<>'rv-bank-evidence') WITH CHECK(bucket_id<>'rv-bank-evidence');
DROP POLICY IF EXISTS rv222_storage_no_delete ON storage.objects;
CREATE POLICY rv222_storage_no_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(bucket_id<>'rv-bank-evidence');
DROP POLICY IF EXISTS rv222_evidence_add ON public.rv222_bank_evidence;
CREATE POLICY rv222_evidence_add ON public.rv222_bank_evidence FOR INSERT TO authenticated WITH CHECK(
 created_by=auth.uid() AND brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
 AND public.rv222_evidence_path_allowed(storage_path)
 AND EXISTS(SELECT 1 FROM public.office_ledger l WHERE l.id=ledger_id AND l.account_id=rv222_bank_evidence.account_id AND l.brokerage_id=rv222_bank_evidence.brokerage_id
 AND split_part(storage_path,'/',3)=l.id::text)
 AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='rv-bank-evidence' AND o.name=storage_path)
);
DROP TRIGGER IF EXISTS rv222_evidence_audit ON public.rv222_bank_evidence;
CREATE TRIGGER rv222_evidence_audit AFTER INSERT ON public.rv222_bank_evidence FOR EACH ROW EXECUTE FUNCTION public.audit_office_change();

-- ===== 223_selected_general_account.sql =====
-- Existing Trust settlement guards retained; select the actual receiving General account.

CREATE OR REPLACE FUNCTION public.rv223_record_brokerage_share(p_deal uuid,p_day date,p_reference text,p_own_fees_confirmed boolean,p_account uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; p public.agent_payouts; r public.office_ledger; a public.office_ledger; g public.office_ledger; t public.office_ledger; bal numeric; expected numeric; gid uuid; tid uuid; oid uuid; ref text:=btrim(coalesce(p_reference,'')); prev text;
BEGIN
 d:=public.rv108_admin(p_deal);
 IF d.rv_stage IS DISTINCT FROM 'Completed' OR d.rv_funds_verified IS NOT TRUE OR d.rv108_commission_receipt_id IS NULL OR d.rv_completed_date IS NULL OR p_day IS NULL OR p_day<d.rv_completed_date OR p_day>(now() AT TIME ZONE 'America/Vancouver')::date OR length(ref) NOT BETWEEN 4 AND 200 THEN RAISE EXCEPTION 'Record actual authorized earned brokerage transfer after completion'; END IF;
 SELECT * INTO p FROM public.agent_payouts WHERE deal_id=d.id AND brokerage_id=d.brokerage_id FOR UPDATE;
 IF NOT FOUND OR p.status IS DISTINCT FROM 'Paid' OR p.ledger_id IS NULL OR p.paid_date IS NULL OR p_day<p.paid_date OR p.net<=0 OR (p.deductions>0 AND p_own_fees_confirmed IS NOT TRUE) OR EXISTS(SELECT 1 FROM public.agent_deal_charges c WHERE c.deal_id=d.id AND c.category NOT IN ('Office fee','Office deduction') AND c.amount+c.gst>0) THEN RAISE EXCEPTION 'Record agent Trust payment first; deductions must belong solely to brokerage, not third-party remittances'; END IF;
 PERFORM id FROM public.office_bank_accounts WHERE brokerage_id=d.brokerage_id ORDER BY id FOR UPDATE;
 r:=public.rv108_receipt(d);
 SELECT * INTO a FROM public.office_ledger l WHERE l.id=p.ledger_id AND l.deal_id=d.id AND l.account_id=r.account_id AND l.brokerage_id=d.brokerage_id AND l.amount=-p.net AND l.reverses_id IS NULL AND NOT EXISTS(SELECT 1 FROM public.office_ledger x WHERE x.reverses_id=l.id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent Trust payment unavailable or reversed'; END IF;
 expected:=public.rv108_expected(d)-p.net;
 IF expected<0 THEN RAISE EXCEPTION 'Agent payment exceeds commission'; END IF;
 IF d.rv108_general_credit_id IS NOT NULL THEN
  SELECT * INTO g FROM public.office_ledger WHERE id=d.rv108_general_credit_id AND deal_id=d.id AND brokerage_id=d.brokerage_id;
  IF g.id IS NOT NULL AND g.account_id=p_account AND g.amount=expected AND g.reference=ref AND g.entry_date=p_day AND NOT EXISTS(SELECT 1 FROM public.office_ledger x WHERE x.reverses_id=g.id) THEN RETURN g.id; END IF;
  RAISE EXCEPTION 'Brokerage transfer already recorded; review rather than repost';
 END IF;
 SELECT coalesce(sum(amount),0) INTO bal FROM public.office_ledger WHERE account_id=r.account_id AND deal_id=d.id AND brokerage_id=d.brokerage_id;
 IF bal<>expected OR (SELECT count(*) FROM public.office_ledger l WHERE l.brokerage_id=d.brokerage_id AND (l.deal_id=d.id OR l.deal_id=d.parent_listing_id))<>(CASE WHEN d.rv108_lawyer_release_id IS NULL THEN 2 ELSE 3 END) OR EXISTS(SELECT 1 FROM public.office_ledger l WHERE l.brokerage_id=d.brokerage_id AND (l.deal_id=d.id OR l.deal_id=d.parent_listing_id) AND (l.account_id<>r.account_id OR l.deal_id<>d.id OR l.reverses_id IS NOT NULL)) THEN RAISE EXCEPTION 'Unexpected ledger movements; accounting review required'; END IF;
 IF expected=0 THEN RETURN NULL; END IF;
 SELECT id INTO gid FROM public.office_bank_accounts WHERE id=p_account AND brokerage_id=d.brokerage_id AND kind='Operating' AND active;
 IF gid IS NULL THEN RAISE EXCEPTION 'Choose an active General account belonging to this brokerage'; END IF;
 tid:=public.post_office_entry(r.account_id,d.id,p_day,'Earned brokerage share transferred to General',-expected,ref,NULL);
 oid:=public.post_office_entry(gid,d.id,p_day,'Earned brokerage share and authorized own fees from Trust',expected,ref,NULL);
 prev:=current_setting('realvolt.lifecycle_rpc',true); PERFORM set_config('realvolt.lifecycle_rpc','yes',true);
 UPDATE public.deal_files SET rv108_general_credit_id=oid WHERE id=d.id;
 PERFORM set_config('realvolt.lifecycle_rpc',coalesce(prev,'no'),true);
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values) VALUES(d.id,auth.uid(),'Earned brokerage share transferred to General',jsonb_build_object('trust_ledger_id',tid,'general_ledger_id',oid,'amount',expected,'reference',ref,'own_fees_confirmed',p_own_fees_confirmed));
 RETURN oid;
END; $$;
REVOKE ALL ON FUNCTION public.rv223_record_brokerage_share(uuid,date,text,boolean,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv223_record_brokerage_share(uuid,date,text,boolean,uuid) TO authenticated;

-- ===== 224_cheque_prepare_gate.sql =====
-- Enforce the same prerequisite for all commission-cheque preparation paths.
CREATE OR REPLACE FUNCTION public.rv224_cheque_prepare_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.agent_payouts; gate jsonb;
BEGIN
 IF NEW.payout_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO p FROM public.agent_payouts WHERE id=NEW.payout_id FOR UPDATE;
 IF NOT FOUND OR p.brokerage_id<>NEW.brokerage_id OR p.deal_id<>NEW.deal_id
    OR p.status<>'Authorized' OR p.net<>NEW.amount
    OR NOT public.is_brokerage_admin(p.brokerage_id) THEN
   RAISE EXCEPTION 'An authorized matching commission payout is required';
 END IF;
 gate:=public.rv_release_gate_status(p.id);
 IF NOT coalesce((gate->>'ready_for_review')::boolean,false) THEN
   RAISE EXCEPTION 'Verify required documents, legal completion and received funds before preparing the commission cheque';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv224_cheque_prepare_gate() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv224_cheque_prepare_gate ON public.office_cheques;
CREATE TRIGGER rv224_cheque_prepare_gate BEFORE INSERT ON public.office_cheques
FOR EACH ROW EXECUTE FUNCTION public.rv224_cheque_prepare_gate();

COMMIT;
SELECT 'PASS - RealVolt accounting migrations 219–224 installed' AS result;
