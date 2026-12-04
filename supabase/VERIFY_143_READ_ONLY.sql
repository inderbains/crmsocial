SELECT p.oid::regprocedure AS function_name,
 p.prorettype='pg_catalog.trigger'::regtype AS trigger_only,
 has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND (p.proname LIKE 'rv_platform_%' OR p.prorettype='pg_catalog.trigger'::regtype OR p.proname IN ('get_public_open_house','register_open_house_visitor','submit_property_showing','track_property_engagement','open_house_sheet_for_pass'))
ORDER BY 1;
SELECT pg_get_functiondef('public.rv_platform_admin_allowed()'::regprocedure);
