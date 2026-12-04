-- 143: restrict direct execution of existing trigger-only functions.
-- No changes to trigger bodies, financial logic, or public registration RPCs.
BEGIN;
DO $patch$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS signature
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prorettype='pg_catalog.trigger'::regtype
    AND p.proname = ANY(ARRAY[
    'number_brokerage_deal',
    'seed_deal_requirements',
    'log_transaction_change',
    'log_allocation_change',
    'log_listing_terms',
    'audit_office_change',
    'guard_live_subscription',
    'sync_agent_reviewer',
    'guard_agent_setup',
    'guard_personnel_document',
    'audit_setup_change',
    'ddf_guard_connection',
    'ddf_guard_property_page',
    'generate_property_social_draft',
    'rv_sync_site_public_marketing_profile',
    'log_deal_workflow_event',
    'guard_office_cheque_against_eft',
    'rv_tx_notify_trigger',
    'rv_payment_notice',
    'rv_doc_notice',
    'rv_no_removed_doc_restore',
    'rv_brokerage_compliance_created',
    'rv_compliance_deal_trigger',
    'rv_snapshot_closed_deal',
    'rv_reject_clearly_wrong_doc_verification',
    'rv056_notify_new_accepted_offer',
    'rv056_seed_firm_sale_report',
    'rv062_on_new_brokerage',
    'rv063_register_named_attachment',
    'rv063_offer_documents_complete',
    'rv073_external_receipt_requires_ledger',
    'rv099_statement_before_archive',
    'rv108_internal_receipt_gate',
    'rv108_trust_before_archive',
    'rv108_guard_commission_instruction'
    ])
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', f.signature);
  END LOOP;
END $patch$;
-- Existing platform RPCs already enforce owner and session verification.
-- Strengthen the base owner predicate for banned accounts; preserve configured owner ID/email.
CREATE OR REPLACE FUNCTION public.rv_platform_admin_allowed() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS(
 SELECT 1 FROM rv_platform_private.admins a JOIN auth.users u ON u.id=a.user_id
 WHERE a.user_id=auth.uid() AND u.email_confirmed_at IS NOT NULL
 AND lower(u.email)='inderbains@gmail.com'
 AND (u.banned_until IS NULL OR u.banned_until<=now()));
$$;
REVOKE ALL ON FUNCTION public.rv_platform_admin_allowed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rv_platform_admin_allowed() TO authenticated;
COMMIT;
