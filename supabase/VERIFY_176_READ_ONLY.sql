-- Metadata only. Does not expose rows, tokens or customer information.
BEGIN TRANSACTION READ ONLY;
SELECT n.nspname,c.relname,c.relrowsecurity AS rls_enabled,
 has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AS anon_access,
 has_table_privilege('authenticated',c.oid,'SELECT') AS authenticated_read,
 has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE') AS authenticated_write
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r','p') AND (n.nspname='rv_platform_private' OR (n.nspname='public' AND (c.relname LIKE 'office_%' OR c.relname LIKE 'rv_mail_%' OR c.relname LIKE 'rv_google_%' OR c.relname LIKE 'rv_meta_%' OR c.relname IN ('crm_contacts','crm_notes','crm_tasks','deal_files','deal_documents','brokerage_members','agent_payouts','social_drafts','open_house_checkins')))) ORDER BY 1,2;
SELECT schemaname,tablename,policyname,permissive,cmd,roles,qual,with_check FROM pg_policies WHERE schemaname='public' AND (tablename LIKE 'office_%' OR tablename IN ('crm_contacts','crm_notes','crm_tasks','deal_files','deal_documents','agent_payouts','social_drafts','open_house_checkins','brokerage_members')) ORDER BY tablename,policyname;
SELECT p.oid::regprocedure AS signature,p.prosecdef AS security_definer,p.proconfig AS settings,
 has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute,
 has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute,
 has_function_privilege('service_role',p.oid,'EXECUTE') AS service_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND (p.proname LIKE 'rv175%' OR p.proname LIKE 'rv_platform%' OR p.proname LIKE 'rv108%' OR p.proname LIKE 'rv105%') ORDER BY 1;
SELECT id,public FROM storage.buckets ORDER BY id;
COMMIT;
