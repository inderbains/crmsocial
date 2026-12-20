-- Real migration 147 has been installed. Reproduce the bridge's permission failure.
SET ROLE service_role;
DO $$ BEGIN
 BEGIN
  PERFORM public.rv147_admin('21600000-0000-4000-8000-000000000001','21610000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'Expected legacy invoker permission failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
