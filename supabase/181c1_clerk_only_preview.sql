-- RealVolt 181C.1: dummy data only. Keep direct Clerk third-party DB auth disabled.
-- Restricted, read-only server diagnostic. Does not change existing RLS or issue sessions.
BEGIN;
CREATE OR REPLACE FUNCTION public.rv_181c1_dummy_workspace()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT CASE WHEN public.rv_181b6_test_link_probe()
 AND NOT EXISTS (SELECT 1 FROM public.office_agents a
   WHERE a.user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid AND a.status='Inactive')
 THEN jsonb_build_object(
   'contact_count', (SELECT count(*) FROM public.crm_contacts c
     WHERE c.user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid
       AND c.full_name='Test Client 181' AND c.email='test@example.com'),
   'listing_count', (SELECT count(*) FROM public.deal_files d
     WHERE d.user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid
       AND d.address='123 Test Street, Surrey' AND d.kind='Listing'
       AND d.review_status='Draft' AND d.rv_deleted_at IS NULL),
   'price', (SELECT CASE WHEN count(*)=1 THEN min(d.price) ELSE NULL END
     FROM public.deal_files d
     WHERE d.user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid
       AND d.address='123 Test Street, Surrey' AND d.kind='Listing'
       AND d.review_status='Draft' AND d.rv_deleted_at IS NULL)
 ) ELSE NULL END;
$$;
REVOKE ALL ON FUNCTION public.rv_181c1_dummy_workspace() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rv_181c1_dummy_workspace() TO service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.rv_181c1_dummy_workspace()','EXECUTE')
 OR has_function_privilege('authenticated','public.rv_181c1_dummy_workspace()','EXECUTE')
 OR NOT has_function_privilege('service_role','public.rv_181c1_dummy_workspace()','EXECUTE') THEN
   RAISE EXCEPTION 'STOP: unexpected preview permissions';
 END IF;
 IF public.rv_181c1_dummy_workspace() IS NULL THEN
   RAISE EXCEPTION 'STOP: approved mapping absent or account ineligible';
 END IF;
END $$;
COMMIT;
SELECT 'PASS - restricted Clerk-only preview installed' AS result;
-- Rollback: DROP FUNCTION IF EXISTS public.rv_181c1_dummy_workspace();
