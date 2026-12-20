-- After 216: the service role can execute only the narrow boolean check.
SET ROLE service_role;
DO $$ DECLARE office uuid:='21610000-0000-4000-8000-000000000001'; other uuid:='21610000-0000-4000-8000-000000000002'; BEGIN
 IF NOT public.rv147_admin('21600000-0000-4000-8000-000000000001',office) THEN RAISE EXCEPTION 'Verified administrator denied'; END IF;
 IF public.rv147_admin('21600000-0000-4000-8000-000000000001',other) THEN RAISE EXCEPTION 'Cross-brokerage administrator accepted'; END IF;
 IF public.rv147_admin('21600000-0000-4000-8000-000000000002',office) THEN RAISE EXCEPTION 'Unverified administrator accepted'; END IF;
 IF public.rv147_admin('21600000-0000-4000-8000-000000000003',office) THEN RAISE EXCEPTION 'Banned administrator accepted'; END IF;
 IF public.rv147_admin('21600000-0000-4000-8000-000000000004',office) THEN RAISE EXCEPTION 'Inactive agent account accepted'; END IF;
 IF public.rv147_admin('21600000-0000-4000-8000-000000000005',office) THEN RAISE EXCEPTION 'Ordinary agent accepted'; END IF;
 IF NOT public.rv147_admin('21600000-0000-4000-8000-000000000006',office) THEN RAISE EXCEPTION 'Expired ban still blocked'; END IF;
 IF public.rv147_admin('21600000-0000-4000-8000-000000000007',office) OR public.rv147_admin(NULL,office) THEN RAISE EXCEPTION 'Nonmember accepted'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF has_table_privilege('service_role','auth.users','SELECT') THEN RAISE EXCEPTION 'Private auth.users access was granted'; END IF;
END $$;
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.rv147_admin('21600000-0000-4000-8000-000000000001','21610000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'Browser can check arbitrary account';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 BEGIN
  PERFORM public.rv147_admin('21600000-0000-4000-8000-000000000001','21610000-0000-4000-8000-000000000001');
  RAISE EXCEPTION 'Anonymous caller can check arbitrary account';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
