-- Staging only. Requires 083, 116, 135 and mail migrations through 140.
BEGIN;
-- Owner-only envelopes, including SECURITY DEFINER void requests.
CREATE OR REPLACE FUNCTION public.can_manage_sign_envelope(e public.sign_envelopes)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND e.user_id=auth.uid()
 AND (e.brokerage_id IS NULL OR e.brokerage_id=public.current_brokerage())
$$;
REVOKE ALL ON FUNCTION public.can_manage_sign_envelope(public.sign_envelopes) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_sign_envelope(public.sign_envelopes) TO authenticated, service_role;
ALTER TABLE public.sign_envelopes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rv141_sign_owner_boundary ON public.sign_envelopes;
CREATE POLICY rv141_sign_owner_boundary ON public.sign_envelopes AS RESTRICTIVE FOR ALL TO authenticated, anon
USING (user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
WITH CHECK (user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()));
-- Children must inherit the visible envelope, even if a permissive policy is added later.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['sign_recipients','sign_events','sign_completed_deliveries'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('DROP POLICY IF EXISTS rv141_envelope_boundary ON public.%I',t);
  EXECUTE format('CREATE POLICY rv141_envelope_boundary ON public.%I AS RESTRICTIVE FOR ALL TO authenticated, anon USING (EXISTS (SELECT 1 FROM public.sign_envelopes e WHERE e.id=%I.envelope_id)) WITH CHECK (EXISTS (SELECT 1 FROM public.sign_envelopes e WHERE e.id=%I.envelope_id))',t,t,t);
 END LOOP;
END $$;
-- Remove broad recipient grants, retaining the exact safe projection from 012.
REVOKE ALL ON public.sign_recipients FROM PUBLIC, anon, authenticated;
GRANT SELECT(id,envelope_id,name,email,signing_order,status,invited_at,invitation_error,verified_at,signed_at,legal_name,decline_reason) ON public.sign_recipients TO authenticated;
UPDATE storage.buckets SET public=false WHERE id='signvolt-files';
DROP POLICY IF EXISTS rv141_sign_storage_boundary ON storage.objects;
CREATE POLICY rv141_sign_storage_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated, anon
USING (bucket_id<>'signvolt-files' OR EXISTS (SELECT 1 FROM public.sign_envelopes e WHERE storage.objects.name LIKE e.user_id::text||'/'||e.id::text||'/%'))
WITH CHECK (bucket_id<>'signvolt-files' OR EXISTS (SELECT 1 FROM public.sign_envelopes e WHERE e.status='Draft' AND storage.objects.name LIKE e.user_id::text||'/'||e.id::text||'/draft/%'));
-- Drafts stay owner-only; do not broaden the existing 135 write/status checks.
ALTER TABLE public.rv_document_kit_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rv141_kit_owner_boundary ON public.rv_document_kit_drafts;
CREATE POLICY rv141_kit_owner_boundary ON public.rv_document_kit_drafts AS RESTRICTIVE FOR ALL TO authenticated, anon
USING (user_id=(SELECT auth.uid()) AND brokerage_id=public.current_brokerage() AND EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=deal_id AND d.user_id=auth.uid() AND d.brokerage_id=public.current_brokerage()))
WITH CHECK (user_id=(SELECT auth.uid()) AND brokerage_id=public.current_brokerage() AND EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=deal_id AND d.user_id=auth.uid() AND d.brokerage_id=public.current_brokerage() AND d.review_status IN ('Draft','Changes requested')));
-- Shared blank forms: prevent any cross-brokerage policy from widening visibility.
ALTER TABLE public.rv_smart_forms ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rv141_forms_boundary ON public.rv_smart_forms;
CREATE POLICY rv141_forms_boundary ON public.rv_smart_forms AS RESTRICTIVE FOR ALL TO authenticated, anon
USING (brokerage_id=public.current_brokerage() AND (published OR public.is_brokerage_admin(brokerage_id)))
WITH CHECK (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id));
COMMIT;
