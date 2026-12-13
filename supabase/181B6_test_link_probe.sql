-- RealVolt 181B.6: temporary diagnostic, dummy-data project ONLY.
-- Keep Clerk third-party auth disabled. Existing Supabase login stays unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION public.rv_181b6_test_link_probe()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
 SELECT EXISTS (
   SELECT 1 FROM rv_clerk_stage_private.identity_links l
   JOIN auth.users u ON u.id = l.legacy_user_id
   WHERE l.issuer = 'https://positive-pheasant-9496.clerk.accounts.dev'
     AND l.clerk_subject = 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM'
     AND l.legacy_user_id = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid
     AND l.revoked_at IS NULL
     AND lower(u.email) = 'real2volt@gmail.com'
     AND u.email_confirmed_at IS NOT NULL
     AND (u.banned_until IS NULL OR u.banned_until <= now())
     AND NOT EXISTS (SELECT 1 FROM rv_platform_private.admins a WHERE a.user_id=u.id)
     AND NOT EXISTS (SELECT 1 FROM public.brokerage_members m WHERE m.user_id=u.id AND m.role='admin')
 );
$$;
REVOKE ALL ON FUNCTION public.rv_181b6_test_link_probe() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rv_181b6_test_link_probe() TO service_role;
DO $$ BEGIN
 IF has_function_privilege('anon','public.rv_181b6_test_link_probe()','EXECUTE')
 OR has_function_privilege('authenticated','public.rv_181b6_test_link_probe()','EXECUTE')
 OR NOT has_function_privilege('service_role','public.rv_181b6_test_link_probe()','EXECUTE')
 THEN RAISE EXCEPTION 'STOP: unexpected diagnostic permissions'; END IF;
 IF NOT public.rv_181b6_test_link_probe() THEN RAISE EXCEPTION 'STOP: test mapping missing, revoked or privileged'; END IF;
END $$;
COMMIT;
SELECT 'PASS - restricted diagnostic installed' AS result;
-- Rollback after test: DROP FUNCTION public.rv_181b6_test_link_probe();
