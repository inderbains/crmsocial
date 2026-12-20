-- Tests run with actual application RPCs, actual base tables, and synthetic users.
CREATE FUNCTION pg_temp.check_true(ok boolean,msg text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %',msg; END IF; RAISE NOTICE 'PASS: %',msg; END $$;
CREATE FUNCTION pg_temp.expect_error(q text, pattern text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN IF SQLERRM !~* pattern THEN RAISE EXCEPTION 'Unexpected error (wanted %): %',pattern,SQLERRM; END IF; RAISE NOTICE 'PASS rejected: %',pattern; RETURN; END;
 RAISE EXCEPTION 'FAIL expected rejection: %',pattern;
END $$;
SELECT pg_temp.check_true((SELECT rv220_gst_status='Unconfirmed' AND rv220_deal_fee=0 FROM public.office_agents WHERE id='50000000-0000-0000-0000-000000000001'),'legacy profile starts with no invented fee or GST registration');
SELECT pg_temp.check_true(NOT has_function_privilege('authenticated','public.rv219_register_closing_pdf(uuid,uuid,text,text,text)','EXECUTE'),'archive RPC service-only');
SELECT pg_temp.check_true(NOT has_function_privilege('authenticated','public.rv220_legacy_authorize_payout(uuid,date)','EXECUTE'),'old payout RPC cannot be called directly');
SET ROLE service_role;
SELECT pg_temp.expect_error($q$SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','pending-fixture','cir',repeat('a',64))$q$,'Accepted reviewed packet required');
SELECT pg_temp.expect_error($q$SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','accepted-fixture','cir',repeat('a',64))$q$,'Authorized approved sale required');
SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','accepted-fixture','cir',repeat('a',64));
SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','accepted-fixture','cir',repeat('a',64));
SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','accepted-fixture','cir',repeat('b',64));
RESET ROLE;
SELECT pg_temp.check_true((SELECT count(*)=2 AND max(version)=2 FROM public.rv219_closing_pdf_versions),'accepted files versioned and duplicate retry idempotent');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.deal_requirements WHERE deal_id='40000000-0000-0000-0000-000000000002' AND label='Commission Instruction Report — CIR (PDF)' AND NOT rv_required),'CIR remains optional');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT pg_temp.expect_error($q$SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000002')$q$,'Assigned brokerage reviewer required');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT pg_temp.expect_error($q$SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000003')$q$,'actual received lawyer');
SELECT pg_temp.expect_error($q$SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000001')$q$,'actual received lawyer');
SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000002');
SELECT pg_temp.check_true((SELECT rv_stage='Completed' AND NOT rv_funds_verified FROM public.deal_files WHERE id='40000000-0000-0000-0000-000000000002'),'legal completion changes only lifecycle, not received funds');
SELECT pg_temp.check_true((SELECT verified AND rv_verified_by=auth.uid() FROM public.deal_requirements WHERE deal_id='40000000-0000-0000-0000-000000000002' AND label='Lawyer completion letter'),'reviewed incoming PDF is linked and stamped');
SELECT pg_temp.expect_error($q$SELECT public.authorize_agent_payout('40000000-0000-0000-0000-000000000002',current_date)$q$,'actual commission receipt required');
SELECT pg_temp.expect_error($q$SELECT public.apply_agent_split('40000000-0000-0000-0000-000000000001')$q$,'Confirm the agent GST registration');
UPDATE public.office_agents SET rv220_gst_status='Registered',rv220_deal_fee=499,rv220_deal_fee_gst_rate=5 WHERE id='50000000-0000-0000-0000-000000000001';
SELECT public.apply_agent_split('40000000-0000-0000-0000-000000000001');
SELECT public.apply_agent_split('40000000-0000-0000-0000-000000000001');
SELECT pg_temp.check_true((SELECT commission_before_gst=16000 AND commission_gst=800 FROM public.agent_commission_allocations WHERE deal_id='40000000-0000-0000-0000-000000000001'),'registered 80% agent allocation and GST');
SELECT pg_temp.check_true((SELECT count(*)=1 AND sum(amount+gst)=523.95 FROM public.agent_deal_charges WHERE deal_id='40000000-0000-0000-0000-000000000001' AND rv220_plan_fee),'plan fee applies GST once');
SELECT public.authorize_agent_payout('40000000-0000-0000-0000-000000000001',current_date) AS payout_id \gset
SELECT pg_temp.check_true((SELECT gross=16000 AND gst=800 AND deductions=628.95 AND net=16171.05 FROM public.agent_payouts WHERE id=:'payout_id'),'payout reserves monthly fee and deal fee exactly once');
SELECT pg_temp.expect_error(format('SELECT public.prepare_office_cheque(%L,NULL,%L,%L,%L,current_date,NULL,%L)','30000000-0000-0000-0000-000000000002',:'payout_id','1001','Synthetic Agent','memo'),'Verify required documents');
UPDATE public.deal_requirements SET verified=true WHERE deal_id='40000000-0000-0000-0000-000000000001' AND label='Lawyer completion letter';
SELECT public.prepare_office_cheque('30000000-0000-0000-0000-000000000002',NULL,:'payout_id','1001','Synthetic Agent',current_date,NULL,'memo') AS cheque_id \gset
SELECT pg_temp.expect_error(format('SELECT public.rv220_reauthorize_unpaid(%L,%L)',:'payout_id','Recalculate fee'),'Void any prepared cheque');
SELECT pg_temp.expect_error(format('SELECT public.issue_office_cheque(%L)',:'cheque_id'),'explicitly approve commission cheque release');
SELECT pg_temp.check_true((SELECT status='Prepared' AND ledger_id IS NULL FROM public.office_cheques WHERE id=:'cheque_id'),'preparation does not post payment');
SELECT public.void_prepared_cheque(:'cheque_id','Test correction');
UPDATE public.office_agents SET rv220_gst_status='Not registered',rv220_deal_fee=300 WHERE id='50000000-0000-0000-0000-000000000001';
SELECT public.rv220_reauthorize_unpaid(:'payout_id','Synthetic registration correction');
SELECT pg_temp.check_true((SELECT gross=16000 AND gst=0 AND deductions=420 AND net=15580 FROM public.agent_payouts WHERE id=:'payout_id'),'unpaid reauthorization uses corrected GST and preserves monthly reservation');
SELECT pg_temp.expect_error($q$SELECT public.rv220_reauthorize_unpaid('90000000-0000-0000-0000-000000000001','Change paid payout')$q$,'Unpaid authorization');
SELECT pg_temp.expect_error($q$SELECT public.rv223_record_brokerage_share('40000000-0000-0000-0000-000000000003',current_date-1,'SHARE-001',true,'30000000-0000-0000-0000-000000000004')$q$,'Choose an active General account');
SELECT public.rv223_record_brokerage_share('40000000-0000-0000-0000-000000000003',current_date-1,'SHARE-001',true,'30000000-0000-0000-0000-000000000003') AS general_id \gset
SELECT pg_temp.check_true(public.rv223_record_brokerage_share('40000000-0000-0000-0000-000000000003',current_date-1,'SHARE-001',true,'30000000-0000-0000-0000-000000000003')=:'general_id','same transfer is idempotent');
SELECT pg_temp.check_true((SELECT account_id='30000000-0000-0000-0000-000000000003' AND amount=5000 FROM public.office_ledger WHERE id=:'general_id'),'selected General account credited exactly once');
SELECT pg_temp.check_true((SELECT sum(amount)=0 FROM public.office_ledger WHERE deal_id='40000000-0000-0000-0000-000000000003' AND account_id='30000000-0000-0000-0000-000000000001'),'Trust file settles to zero');
SELECT '20000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000002/80000000-0000-0000-0000-000000000003/receipt.pdf' AS evidence_path \gset
INSERT INTO storage.objects(bucket_id,name) VALUES ('rv-bank-evidence',:'evidence_path');
INSERT INTO public.rv222_bank_evidence(ledger_id,brokerage_id,account_id,file_name,storage_path,created_by)
 VALUES('80000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','receipt.pdf',:'evidence_path',auth.uid());
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.rv222_bank_evidence),'authorized evidence accessible');
UPDATE storage.objects SET name=name||'-changed' WHERE bucket_id='rv-bank-evidence' AND name=:'evidence_path';
DELETE FROM storage.objects WHERE bucket_id='rv-bank-evidence' AND name=:'evidence_path';
SELECT pg_temp.check_true((SELECT count(*)=1 FROM storage.objects WHERE bucket_id='rv-bank-evidence' AND name=:'evidence_path'),'legacy broad storage policy cannot overwrite/delete evidence');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.rv222_bank_evidence),'other brokerage cannot read evidence metadata');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='rv-bank-evidence'),'other brokerage cannot read evidence storage');
SELECT pg_temp.expect_error(format('INSERT INTO storage.objects(bucket_id,name) VALUES (%L,%L)','rv-bank-evidence',:'evidence_path'||'-attack'),'row-level security');
RESET ROLE;
SELECT pg_temp.check_true((SELECT amount=21000 FROM public.office_ledger WHERE id='80000000-0000-0000-0000-000000000003'),'evidence attachment never changes ledger amount');
SELECT pg_temp.check_true((SELECT status='Paid' AND net=16000 AND gst=0 FROM public.agent_payouts WHERE id='90000000-0000-0000-0000-000000000001'),'old paid payout unchanged');
SELECT 'PASS migrations 219–224 integration checks' AS result;

-- Extend the same disposable database to the correction and final-report migrations.
-- BEGIN GENERATED 225-226 SQL
-- RealVolt 225–226. Apply after 219–224; one atomic transaction.
-- Backup first. Never modifies paid payout amounts or sends email.
BEGIN;

-- supabase/225_targeted_document_corrections.sql
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='deal_requirements' AND column_name='rv225_correction_requested') THEN
  ALTER TABLE public.deal_requirements ADD COLUMN rv225_correction_requested boolean NOT NULL DEFAULT false;
  UPDATE public.deal_requirements r SET rv225_correction_requested=true
  FROM public.deal_files d WHERE d.id=r.deal_id AND d.review_status='Changes requested' AND d.rv_deleted_at IS NULL
   AND NOT coalesce(r.verified,false) AND NOT coalesce(r.rv_waived,false)
   AND (coalesce(r.rv_required,true) OR r.document_id IS NOT NULL);
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.rv225_mark_corrections() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.review_status='Changes requested' AND OLD.review_status='Submitted' THEN
  UPDATE public.deal_requirements r SET rv225_correction_requested=
   (NOT coalesce(r.verified,false) AND NOT coalesce(r.rv_waived,false) AND (coalesce(r.rv_required,true) OR r.document_id IS NOT NULL))
  WHERE r.deal_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv225_mark_corrections() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv225_mark_corrections ON public.deal_files;
CREATE TRIGGER rv225_mark_corrections AFTER UPDATE OF review_status ON public.deal_files
FOR EACH ROW EXECUTE FUNCTION public.rv225_mark_corrections();

CREATE OR REPLACE FUNCTION public.rv225_guard_correction_submission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.review_status='Changes requested' AND NEW.review_status='Submitted' AND EXISTS(
  SELECT 1 FROM public.deal_requirements r WHERE r.deal_id=NEW.id AND r.rv225_correction_requested
 ) THEN RAISE EXCEPTION 'Replace the documents requested by Back Office before resubmitting'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv225_guard_correction_submission() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv225_guard_correction_submission ON public.deal_files;
CREATE TRIGGER rv225_guard_correction_submission BEFORE UPDATE OF review_status ON public.deal_files
FOR EACH ROW EXECUTE FUNCTION public.rv225_guard_correction_submission();

CREATE OR REPLACE FUNCTION public.rv225_protect_approved_correction_doc() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.verified AND EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=OLD.deal_id
   AND d.review_status='Changes requested' AND d.user_id=auth.uid()) THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Approved document is locked during corrections'; END IF;
  IF NEW.document_id IS DISTINCT FROM OLD.document_id OR NEW.verified IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Approved document is locked during corrections';
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv225_protect_approved_correction_doc() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv225_protect_approved_correction_doc ON public.deal_requirements;
CREATE TRIGGER rv225_protect_approved_correction_doc BEFORE UPDATE OR DELETE ON public.deal_requirements
FOR EACH ROW EXECUTE FUNCTION public.rv225_protect_approved_correction_doc();

CREATE OR REPLACE FUNCTION public.rv225_replace_requested_doc(p_deal uuid,p_requirement uuid,p_document uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; r public.deal_requirements; f public.deal_documents;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.user_id<>auth.uid() OR d.brokerage_id IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
   OR d.rv_deleted_at IS NOT NULL OR d.review_status<>'Changes requested' OR d.rv_stage IN ('Archived','Completed','Collapsed') THEN
  RAISE EXCEPTION 'Only the assigned agent can replace requested documents';
 END IF;
 SELECT * INTO r FROM public.deal_requirements WHERE id=p_requirement AND deal_id=d.id FOR UPDATE;
 IF NOT FOUND OR NOT r.rv225_correction_requested OR r.verified OR r.rv_waived THEN RAISE EXCEPTION 'This document is not awaiting correction'; END IF;
 SELECT * INTO f FROM public.deal_documents WHERE id=p_document AND deal_id=d.id;
 IF NOT FOUND OR f.id IS NOT DISTINCT FROM r.document_id OR split_part(f.path,'/',1)<>auth.uid()::text OR split_part(f.path,'/',2)<>d.id::text
  OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='transaction-files' AND o.name=f.path)
  OR EXISTS(SELECT 1 FROM public.deal_requirements q WHERE q.deal_id=d.id AND q.document_id=f.id) THEN
  RAISE EXCEPTION 'Upload a new replacement document for this exact requirement';
 END IF;
 UPDATE public.deal_requirements SET document_id=f.id,verified=false,rv225_correction_requested=false WHERE id=r.id;
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values)
 VALUES(d.id,auth.uid(),'Requested document replaced',jsonb_build_object('requirement_id',r.id,'previous_document_id',r.document_id,'replacement_document_id',f.id));
 RETURN r.id;
END $$;
REVOKE ALL ON FUNCTION public.rv225_replace_requested_doc(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv225_replace_requested_doc(uuid,uuid,uuid) TO authenticated;

-- supabase/226_annual_deal_cap_gst_reports.sql
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv226_annual_deal_cap numeric(12,2) NOT NULL DEFAULT 10000
 CHECK(rv226_annual_deal_cap BETWEEN 0 AND 10000);

CREATE OR REPLACE FUNCTION public.rv226_is_deal_fee(c jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(c->>'rv220_plan_fee','false')='true'
 OR (coalesce(c->>'category','')||' '||coalesce(c->>'description','')) ~* '(deal|transaction)[ _-]*fee'
$$;
REVOKE ALL ON FUNCTION public.rv226_is_deal_fee(jsonb) FROM PUBLIC,anon,authenticated;

-- Authorized statements reserve the cap; paid statements consume it. Count before GST;
-- use immutable snapshots, and only fall back to historical charge rows when absent.
CREATE OR REPLACE FUNCTION public.rv226_used_deal_cap(p_profile uuid,p_exclude uuid,p_day date) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(sum(
  CASE WHEN jsonb_typeof(p.snapshot->'charges')='array' THEN
   (SELECT coalesce(sum((c->>'amount')::numeric),0) FROM jsonb_array_elements(p.snapshot->'charges') c WHERE public.rv226_is_deal_fee(c))
  ELSE (SELECT coalesce(sum(c.amount),0) FROM public.agent_deal_charges c WHERE c.deal_id=p.deal_id AND public.rv226_is_deal_fee(to_jsonb(c))) END
 ),0)
 FROM public.agent_payouts p JOIN public.deal_files d ON d.id=p.deal_id
 WHERE p.profile_id=p_profile AND p.deal_id IS DISTINCT FROM p_exclude
 AND p.status IN ('Authorized','Paid')
 AND coalesce(d.rv_completed_date,d.completion_date)>=date_trunc('year',p_day)::date
 AND coalesce(d.rv_completed_date,d.completion_date)<(date_trunc('year',p_day)+interval '1 year')::date
$$;
REVOKE ALL ON FUNCTION public.rv226_used_deal_cap(uuid,uuid,date) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rv220_calculate_allocation(p_deal uuid,p_reauthorize boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; a public.office_agents; gross numeric; tax numeric; fee public.agent_deal_charges; cap_day date; used numeric; manual_fee numeric; allowed_fee numeric;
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
 IF a.rv220_gst_status='Registered' AND (btrim(coalesce(a.gst_number,''))='' OR a.commission_gst_rate<>5) THEN RAISE EXCEPTION 'Registered agent needs a confirmed GST number and 5%% rate'; END IF;
 gross:=round((CASE WHEN d.representation='listing' THEN d.listing_commission ELSE d.selling_commission END)*a.agent_split/100,2);
 tax:=CASE WHEN a.rv220_gst_status='Registered' THEN round(gross*a.commission_gst_rate/100,2) ELSE 0 END;
 INSERT INTO public.agent_commission_allocations(deal_id,commission_before_gst,commission_gst,notes)
 VALUES(d.id,gross,tax,'Agent share '||a.agent_split||'%; GST status: '||a.rv220_gst_status)
 ON CONFLICT(deal_id) DO UPDATE SET commission_before_gst=EXCLUDED.commission_before_gst,commission_gst=EXCLUDED.commission_gst;
 -- Calendar year is determined by actual completion (planned date for previews).
 -- Agent row is already locked, serializing simultaneous authorizations for that agent.
 cap_day:=coalesce(d.rv_completed_date,d.completion_date);
 IF cap_day IS NULL THEN RAISE EXCEPTION 'Enter the completion date before calculating deal fees'; END IF;
 used:=public.rv226_used_deal_cap(a.id,d.id,cap_day);
 SELECT coalesce(sum(c.amount),0) INTO manual_fee FROM public.agent_deal_charges c
 WHERE c.deal_id=d.id AND NOT c.rv220_plan_fee AND public.rv226_is_deal_fee(to_jsonb(c));
 IF EXISTS(SELECT 1 FROM public.agent_deal_charges c WHERE c.deal_id=d.id AND NOT c.rv220_plan_fee AND public.rv226_is_deal_fee(to_jsonb(c)) AND c.gst<>round(c.amount*0.05,2)) THEN
  RAISE EXCEPTION 'Check GST on the manually entered deal fee (5%%) before authorizing';
 END IF;
 IF manual_fee>greatest(0,a.rv226_annual_deal_cap-used) THEN
  RAISE EXCEPTION 'Manual deal fee exceeds remaining annual cap. Adjust the unpaid fee before authorizing';
 END IF;
 allowed_fee:=CASE WHEN manual_fee>0 THEN 0 ELSE least(a.rv220_deal_fee,greatest(0,a.rv226_annual_deal_cap-used)) END;
 SELECT * INTO fee FROM public.agent_deal_charges WHERE deal_id=d.id AND rv220_plan_fee FOR UPDATE;
 IF fee.id IS NOT NULL THEN
  IF allowed_fee=0 THEN DELETE FROM public.agent_deal_charges WHERE id=fee.id;
  ELSE UPDATE public.agent_deal_charges SET amount=allowed_fee,gst=round(allowed_fee*0.05,2) WHERE id=fee.id; END IF;
 ELSIF allowed_fee>0 THEN
  INSERT INTO public.agent_deal_charges(deal_id,category,description,amount,gst,rv220_plan_fee)
  VALUES(d.id,'Office fee','Deal fee — saved agent plan',allowed_fee,round(allowed_fee*0.05,2),true);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv220_calculate_allocation(uuid,boolean) FROM PUBLIC,anon,authenticated;

-- Stable paid statements, without granting agents visibility into the bank ledger or other agents.
CREATE OR REPLACE FUNCTION public.rv226_paid_commission_report(p_from date,p_to date,p_profile uuid DEFAULT NULL,p_office boolean DEFAULT false)
RETURNS TABLE(payout_id uuid,deal_id uuid,profile_id uuid,agent_name text,property text,transaction_number text,
 completion_day date,paid_date date,payment_reference text,ledger_reference text,
 gross numeric,gst numeric,deductions numeric,net numeric,snapshot jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>(now() at time zone 'America/Vancouver')::date THEN
  RAISE EXCEPTION 'Sign in and select a valid reporting period';
 END IF;
 RETURN QUERY SELECT p.id,p.deal_id,p.profile_id,coalesce(nullif(p.snapshot->'plan'->>'full_name',''),a.full_name),
 d.address,d.transaction_number::text,d.rv_completed_date,p.paid_date,coalesce(p.payment_reference,''),
 'LED-'||replace(l.id::text,'-',''),p.gross,p.gst,p.deductions,p.net,p.snapshot
 FROM public.agent_payouts p
 JOIN public.office_agents a ON a.id=p.profile_id AND a.brokerage_id=p.brokerage_id
 JOIN public.deal_files d ON d.id=p.deal_id AND d.brokerage_id=p.brokerage_id
 JOIN public.office_ledger l ON l.id=p.ledger_id AND l.brokerage_id=p.brokerage_id AND l.deal_id=p.deal_id AND l.amount=-p.net
 WHERE p.status='Paid' AND p.paid_date BETWEEN p_from AND p_to
 AND (p_profile IS NULL OR p.profile_id=p_profile)
 AND ((NOT p_office AND a.user_id=auth.uid()) OR (p_office AND p.brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(p.brokerage_id)))
 AND NOT EXISTS(SELECT 1 FROM public.office_ledger reversal WHERE reversal.reverses_id=l.id AND reversal.entry_date<=p_to)
 ORDER BY p.paid_date,p.id;
END $$;
REVOKE ALL ON FUNCTION public.rv226_paid_commission_report(date,date,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv226_paid_commission_report(date,date,uuid,boolean) TO authenticated;

COMMIT;
SELECT 'PASS - RealVolt migrations 225 and 226 installed' AS result;
-- END GENERATED 225-226 SQL
BEGIN;
SET session_replication_role=replica;
INSERT INTO public.deal_files(id,user_id,brokerage_id,kind,address,review_status,rv_stage,rv_firm_date,contract_date,completion_date,sale_price,buyer_name,seller_name,representation,transaction_number)
 VALUES('40000000-0000-0000-0000-000000000015','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Sale','Synthetic correction file','Submitted','Sold',current_date-1,current_date-2,current_date,500000,'Buyer','Seller','listing',900);
INSERT INTO public.deal_documents(id,deal_id,name,path) VALUES
 ('70000000-0000-0000-0000-000000000015','40000000-0000-0000-0000-000000000015','Approved.pdf','10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000015/approved.pdf'),
 ('70000000-0000-0000-0000-000000000016','40000000-0000-0000-0000-000000000015','Wrong.pdf','10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000015/wrong.pdf'),
 ('70000000-0000-0000-0000-000000000017','40000000-0000-0000-0000-000000000015','Replacement.pdf','10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000015/replacement.pdf');
INSERT INTO storage.objects(bucket_id,name) SELECT 'transaction-files',path FROM public.deal_documents WHERE deal_id='40000000-0000-0000-0000-000000000015';
INSERT INTO public.deal_requirements(id,deal_id,label,document_id,verified,rv_phase,rv_required) VALUES
 ('71000000-0000-0000-0000-000000000015','40000000-0000-0000-0000-000000000015','Approved document','70000000-0000-0000-0000-000000000015',true,'firm',true),
 ('71000000-0000-0000-0000-000000000016','40000000-0000-0000-0000-000000000015','Receipt of funds','70000000-0000-0000-0000-000000000016',false,'firm',true),
 ('71000000-0000-0000-0000-000000000017','40000000-0000-0000-0000-000000000015','Optional addendum',NULL,false,'firm',false);
-- A prior synthetic settled statement used most of the annual deal-fee cap.
UPDATE public.agent_payouts SET snapshot=jsonb_build_object('charges',jsonb_build_array(jsonb_build_object('description','Deal fee','amount',9800,'gst',490,'rv220_plan_fee',true),jsonb_build_object('description','Monthly office fee','amount',1000,'gst',50))) WHERE id='90000000-0000-0000-0000-000000000001';
SET session_replication_role=origin;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
UPDATE public.deal_files SET review_status='Changes requested',review_notes='Replace Receipt of funds' WHERE id='40000000-0000-0000-0000-000000000015';
SELECT pg_temp.check_true((SELECT count(*)=1 AND bool_and(label='Receipt of funds') FROM public.deal_requirements WHERE deal_id='40000000-0000-0000-0000-000000000015' AND rv225_correction_requested),'only unapproved required receipt is returned');
SELECT pg_temp.check_true((SELECT verified AND NOT rv225_correction_requested FROM public.deal_requirements WHERE id='71000000-0000-0000-0000-000000000015'),'checked approval survives request');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT pg_temp.expect_error($q$UPDATE public.deal_files SET review_status='Submitted' WHERE id='40000000-0000-0000-0000-000000000015'$q$,'Replace the documents requested');
SELECT pg_temp.expect_error($q$SELECT public.rv225_replace_requested_doc('40000000-0000-0000-0000-000000000015','71000000-0000-0000-0000-000000000015','70000000-0000-0000-0000-000000000017')$q$,'not awaiting correction');
SELECT public.rv225_replace_requested_doc('40000000-0000-0000-0000-000000000015','71000000-0000-0000-0000-000000000016','70000000-0000-0000-0000-000000000017');
SELECT pg_temp.check_true((SELECT document_id='70000000-0000-0000-0000-000000000017' AND NOT verified AND NOT rv225_correction_requested FROM public.deal_requirements WHERE id='71000000-0000-0000-0000-000000000016'),'replacement retains pending verification but clears correction gate');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,false)),'own agent sees only actual ledger-confirmed payout');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,true)),'other brokerage cannot access paid reports');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
UPDATE public.office_agents SET rv226_annual_deal_cap=10000,rv220_deal_fee=499,rv220_gst_status='Registered',commission_gst_rate=5 WHERE id='50000000-0000-0000-0000-000000000001';
SELECT public.rv220_reauthorize_unpaid(:'payout_id','Synthetic annual cap correction');
SELECT pg_temp.check_true((SELECT amount=200 AND gst=10 FROM public.agent_deal_charges WHERE deal_id='40000000-0000-0000-0000-000000000001' AND rv220_plan_fee),'partial last fee leaves exactly 10000 before GST; recurring fee excluded');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,true)),'office report includes paid not unpaid authorizations');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,false)),'admin personal report does not reveal other agents');
RESET ROLE;
SELECT pg_temp.check_true(public.rv226_used_deal_cap('50000000-0000-0000-0000-000000000001',NULL,current_date)=10000,'authorized fee reserves cap');
SELECT pg_temp.check_true(public.rv226_used_deal_cap('50000000-0000-0000-0000-000000000001',NULL,(current_date+interval '1 year')::date)=0,'cap starts again in new calendar year');
ROLLBACK;
SELECT 'PASS migrations 225 and 226 disposable integration checks' AS result;
