-- Staging first. Requires 175A and 175B. Atomic, repeatable; no business records changed.
BEGIN;
ALTER TABLE rv_platform_private.complimentary_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_platform_private.saas_test_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE rv_platform_private.complimentary_access, rv_platform_private.saas_test_events FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.rv175_get_access(uuid), public.rv175_set_access(uuid,text,text,integer,date,text), public.rv175b_quote(uuid), public.rv175b_record_test_event(text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.rv175_get_access(uuid), public.rv175_set_access(uuid,text,text,integer,date,text), public.rv175b_quote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rv175b_record_test_event(text,text,text) TO service_role;
-- Verify the intended grants before committing; inherited privileges also count.
DO $$
DECLARE r regclass; f regprocedure; role_name text;
BEGIN
 FOREACH r IN ARRAY ARRAY['rv_platform_private.complimentary_access'::regclass,'rv_platform_private.saas_test_events'::regclass] LOOP
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
   IF has_table_privilege(role_name,r,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN RAISE EXCEPTION 'Unexpected direct table privilege: % / %',r,role_name; END IF;
  END LOOP;
 END LOOP;
 FOREACH f IN ARRAY ARRAY['public.rv175_get_access(uuid)'::regprocedure,'public.rv175_set_access(uuid,text,text,integer,date,text)'::regprocedure,'public.rv175b_quote(uuid)'::regprocedure] LOOP
  IF has_function_privilege('anon',f,'EXECUTE') OR has_function_privilege('service_role',f,'EXECUTE') OR NOT has_function_privilege('authenticated',f,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected RPC grants: %',f; END IF;
 END LOOP;
 f:='public.rv175b_record_test_event(text,text,text)'::regprocedure;
 IF has_function_privilege('anon',f,'EXECUTE') OR has_function_privilege('authenticated',f,'EXECUTE') OR NOT has_function_privilege('service_role',f,'EXECUTE') THEN RAISE EXCEPTION 'Unexpected webhook RPC grants'; END IF;
END $$;
COMMIT;
