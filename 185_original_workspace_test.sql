-- 185 — one-time ORIGINAL WORKSPACE bridge for the approved dummy account ONLY.
-- Does not modify existing policies, roles, records, or previous migrations.
-- Run as postgres; use only the backed-up test-data project with external effects disabled.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS rv_clerk_production_private.original_test_session_claims (
  clerk_session_id text PRIMARY KEY CHECK (clerk_session_id ~ '^sess_[A-Za-z0-9]+$'),
  claimed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE rv_clerk_production_private.original_test_session_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE rv_clerk_production_private.original_test_session_claims FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.rv_185_original_test_eligible()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $$
 SELECT EXISTS (
  SELECT 1 FROM rv_clerk_production_private.identity_links l
  JOIN auth.users u ON u.id=l.legacy_user_id
  WHERE l.issuer='https://clerk.realvolt.ca'
    AND l.clerk_subject='user_3NTpWvtWrlJOshHY0DpPqsSGal7'
    AND l.legacy_user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid
    AND l.revoked_at IS NULL AND lower(u.email)='real2volt@gmail.com'
    AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
    AND NOT EXISTS (SELECT 1 FROM rv_platform_private.admins a WHERE a.user_id=u.id)
    AND NOT EXISTS (SELECT 1 FROM public.brokerage_members m WHERE m.user_id=u.id AND m.role<>'agent')
    AND NOT EXISTS (SELECT 1 FROM public.office_agents a WHERE a.user_id=u.id AND a.status='Inactive')
    AND NOT EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id=u.id)
 );
$$;
CREATE OR REPLACE FUNCTION public.rv_185_claim_original_test_session(p_sid text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
 IF p_sid IS NULL OR p_sid !~ '^sess_[A-Za-z0-9]+$' OR length(p_sid)>128 OR NOT public.rv_185_original_test_eligible() THEN RETURN false; END IF;
 INSERT INTO rv_clerk_production_private.original_test_session_claims(clerk_session_id) VALUES(p_sid) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.rv_185_original_test_eligible() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.rv_185_claim_original_test_session(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv_185_original_test_eligible() TO service_role;
GRANT EXECUTE ON FUNCTION public.rv_185_claim_original_test_session(text) TO service_role;
DO $$
DECLARE r text;
BEGIN
 FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
  IF has_function_privilege(r,'public.rv_185_original_test_eligible()','EXECUTE') OR has_function_privilege(r,'public.rv_185_claim_original_test_session(text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected bridge permission for %',r; END IF;
 END LOOP;
 IF NOT public.rv_185_original_test_eligible() THEN RAISE EXCEPTION 'Approved linked test account is not eligible; no changes committed'; END IF;
 IF public.rv_185_claim_original_test_session('invalid') THEN RAISE EXCEPTION 'Invalid session accepted'; END IF;
END $$;
COMMIT;
SELECT '185 original workspace test bridge prepared' AS result;
