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
