-- RealVolt 216 — repair the server-only brokerage email authorization predicate.
-- Migration 147 used SECURITY INVOKER, so direct calls by service_role can fail
-- when auth.users is correctly inaccessible to it. Keep auth.users private.
-- No changes to membership, assignment, users, recipients, or email delivery.
BEGIN;

CREATE OR REPLACE FUNCTION public.rv147_admin(p_user uuid,p_brokerage uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (
   SELECT 1 FROM public.brokerage_members m
   JOIN auth.users u ON u.id=m.user_id
   WHERE m.user_id=p_user AND m.brokerage_id=p_brokerage AND m.role='admin'
     AND u.email_confirmed_at IS NOT NULL
     AND (u.banned_until IS NULL OR u.banned_until<=now())
     AND NOT EXISTS (
       SELECT 1 FROM public.office_agents a
       WHERE a.user_id=m.user_id AND a.status='Inactive'
     )
 );
$$;

-- Only the trusted server may ask the function about an account.
-- Existing callers still independently validate the signed-in user and,
-- for closing emails, the transaction's assigned reviewer and brokerage.
REVOKE ALL ON FUNCTION public.rv147_admin(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv147_admin(uuid,uuid) TO service_role;

DO $verify$
DECLARE fn_owner text;
BEGIN
 SELECT pg_get_userbyid(p.proowner) INTO fn_owner FROM pg_proc p
 WHERE p.oid='public.rv147_admin(uuid,uuid)'::regprocedure;
 IF NOT has_schema_privilege(fn_owner,'auth','USAGE')
    OR NOT has_table_privilege(fn_owner,'auth.users','SELECT')
    OR NOT has_table_privilege(fn_owner,'public.brokerage_members','SELECT')
    OR NOT has_table_privilege(fn_owner,'public.office_agents','SELECT') THEN
   RAISE EXCEPTION 'The brokerage mail function owner lacks the required read permissions; review the owner before applying this migration.';
 END IF;
 IF has_function_privilege('anon','public.rv147_admin(uuid,uuid)','EXECUTE')
    OR has_function_privilege('authenticated','public.rv147_admin(uuid,uuid)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.rv147_admin(uuid,uuid)','EXECUTE') THEN
   RAISE EXCEPTION 'Unexpected brokerage mail authorization grants';
 END IF;
END;
$verify$;

COMMIT;
SELECT 'PASS - server-only brokerage mail authorization installed' AS result;
