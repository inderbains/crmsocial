-- Keep individual approvals and deliver targeted corrections without reopening approved files.
BEGIN;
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

COMMIT;
SELECT 'PASS - targeted document corrections installed' AS result;
