-- RealVolt 142: scoped database defense in depth. Staging first; requires prior migrations.
BEGIN;
-- Reassert the established 083 boundaries, without changing lifecycle RPCs.
-- Required core tables must exist; a missing table aborts the transaction.
ALTER TABLE public.deal_files ENABLE ROW LEVEL SECURITY;
-- Remove the historical broad admin policy and the accepted-offer draft exception.
DROP POLICY IF EXISTS brokerage_admin_profile_deals ON public.deal_files;
DROP POLICY IF EXISTS deal_read ON public.deal_files;
CREATE POLICY deal_read ON public.deal_files FOR SELECT TO authenticated USING (
 (user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested'))
);
-- Restrictive policies AND with all existing permissive policies, including future ones.
-- Keep owner access unchanged. Office sees only submitted / previously reviewed states.
DROP POLICY IF EXISTS rv083_deal_boundary ON public.deal_files;
CREATE POLICY rv083_deal_boundary ON public.deal_files AS RESTRICTIVE FOR ALL TO public
 USING ((user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')))
 WITH CHECK ((user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')));
-- Add defense-in-depth guards to known private tables. Preserve original operation grants,
-- foreign-key validation and policies. Optional not-installed modules are listed as NOTICE.
DO $$
DECLARE x record; rel regclass;
BEGIN
 FOR x IN SELECT * FROM (VALUES
 ('rv109_agent_expenses','user_id'),('crm_contacts','user_id'),('crm_notes','user_id'),('crm_tasks','user_id'),
 ('agent_workspace_profiles','user_id'),('agent_personal_dates','user_id'),('rv_agent_dashboard_preferences','user_id'),
 ('workspace_settings','user_id'),('social_drafts','user_id'),('brand_kits','user_id'),
 ('open_house_events','user_id'),('open_house_checkins','owner_user_id'),
 ('property_showing_requests','user_id'),('property_engagement','owner_user_id'),
 ('buyer_saved_searches','user_id'),('meta_ad_plans','user_id'),
 ('marketing_sender_preferences','user_id'),('marketing_email_campaigns','user_id'),
 ('marketing_automation_preferences','user_id'),('rv_post_sale_followup_plans','user_id'),
 ('rvcrm_real_estate_profiles','user_id'),('rvcrm_contact_deals','user_id'),('rvcrm_ai_drafts','user_id'),
 ('rvcrm_deal_milestones','user_id'),('rvcrm_qualification_audit','user_id'),('rvcrm_followup_nudges','user_id'),
 ('rv_ai_generations','user_id'),('rv_funnel_auto_events','user_id'),('rv_auto_workflows','user_id'),('rv_auto_steps','user_id'),
 ('rv_auto_runs','user_id'),('rv_auto_jobs','user_id'),('rv_auto_email_drafts','user_id')
 ) AS v(tbl,owner_col) LOOP
  rel:=to_regclass(format('public.%I',x.tbl));
  IF rel IS NULL THEN RAISE NOTICE 'Optional table not installed: %',x.tbl; CONTINUE; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=rel AND attname=x.owner_col AND atttypid='uuid'::regtype AND NOT attisdropped) THEN
   RAISE EXCEPTION 'Unexpected owner schema on %. Review before applying 142.',x.tbl;
  END IF;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',x.tbl);
  EXECUTE format('DROP POLICY IF EXISTS rv083_owner_boundary ON public.%I',x.tbl);
  EXECUTE format('CREATE POLICY rv083_owner_boundary ON public.%I AS RESTRICTIVE FOR ALL TO public USING (%I=(SELECT auth.uid())) WITH CHECK (%I=(SELECT auth.uid()))',x.tbl,x.owner_col,x.owner_col);
 END LOOP;
END $$;
-- Dependent file records inherit the parent deal's RLS. No new permission is granted.
DO $$
DECLARE t text; rel regclass;
BEGIN
 FOREACH t IN ARRAY ARRAY['deal_documents','deal_requirements','listing_terms','agent_commission_allocations','agent_deal_charges','transaction_audit_events','closing_deliveries','rv_closed_file_folders','deal_workflow_events'] LOOP
  rel:=to_regclass(format('public.%I',t));
  IF rel IS NULL THEN RAISE NOTICE 'Optional child table not installed: %',t; CONTINUE; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid=rel AND attname='deal_id' AND atttypid='uuid'::regtype AND NOT attisdropped) THEN RAISE EXCEPTION 'Unexpected deal_id schema: %',t; END IF;
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('DROP POLICY IF EXISTS rv083_parent_boundary ON public.%I',t);
  EXECUTE format('CREATE POLICY rv083_parent_boundary ON public.%I AS RESTRICTIVE FOR SELECT TO public USING (EXISTS (SELECT 1 FROM public.deal_files d WHERE d.id=%I.deal_id))',t,t);
 END LOOP;
END $$;
-- No other storage bucket is changed. Private transaction downloads must link to a visible deal.
UPDATE storage.buckets SET public=false WHERE id='transaction-files';
DROP POLICY IF EXISTS rv083_transaction_download_boundary ON storage.objects;
CREATE POLICY rv083_transaction_download_boundary ON storage.objects AS RESTRICTIVE FOR SELECT TO public
 USING (bucket_id <> 'transaction-files' OR EXISTS (
  SELECT 1 FROM public.deal_documents f JOIN public.deal_files d ON d.id=f.deal_id WHERE f.path=storage.objects.name
 ));
-- Membership directory is private to the account or authorized brokerage administrator.
DROP POLICY IF EXISTS rv083_membership_boundary ON public.brokerage_members;
CREATE POLICY rv083_membership_boundary ON public.brokerage_members AS RESTRICTIVE FOR SELECT TO public
 USING (user_id=(SELECT auth.uid()) OR public.is_brokerage_admin(brokerage_id));

-- Preserve existing permissive policies but also enforce linked CRM ownership.
DROP POLICY IF EXISTS rv142_note_contact ON public.crm_notes;
CREATE POLICY rv142_note_contact ON public.crm_notes AS RESTRICTIVE FOR ALL TO public
 USING (EXISTS (SELECT 1 FROM public.crm_contacts c WHERE c.id=crm_notes.contact_id AND c.user_id=(SELECT auth.uid())))
 WITH CHECK (EXISTS (SELECT 1 FROM public.crm_contacts c WHERE c.id=crm_notes.contact_id AND c.user_id=(SELECT auth.uid())));
DROP POLICY IF EXISTS rv142_task_contact ON public.crm_tasks;
CREATE POLICY rv142_task_contact ON public.crm_tasks AS RESTRICTIVE FOR ALL TO public
 USING (contact_id IS NULL OR EXISTS (SELECT 1 FROM public.crm_contacts c WHERE c.id=crm_tasks.contact_id AND c.user_id=(SELECT auth.uid())))
 WITH CHECK (contact_id IS NULL OR EXISTS (SELECT 1 FROM public.crm_contacts c WHERE c.id=crm_tasks.contact_id AND c.user_id=(SELECT auth.uid())));
-- Reassert browser denial for server-only mail tables; existing service grants retained.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['rv_mail_connections','rv_mail_oauth_states','rv_mail_outbox','rv_mail_schedule'] LOOP
 IF to_regclass(format('public.%I',t)) IS NULL THEN RAISE EXCEPTION 'Missing mail table %; install previous migrations first',t; END IF;
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated',t);
 EXECUTE format('DROP POLICY IF EXISTS rv142_server_only ON public.%I',t);
 EXECUTE format('CREATE POLICY rv142_server_only ON public.%I AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',t);
 END LOOP;
END $$;
COMMIT;
