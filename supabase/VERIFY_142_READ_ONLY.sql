-- Read-only catalog evidence. Does not simulate authenticated users.
SELECT tablename, policyname, permissive, cmd, roles, qual, with_check
FROM pg_policies WHERE schemaname IN ('public','storage')
AND (policyname LIKE 'rv083_%' OR policyname LIKE 'rv142_%' OR policyname='deal_read')
ORDER BY tablename, policyname;
SELECT c.relname AS table_name,c.relrowsecurity AS rls_enabled,
 has_table_privilege('authenticated',c.oid,'SELECT') AS authenticated_select,
 has_table_privilege('anon',c.oid,'SELECT') AS anonymous_select
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('crm_contacts','crm_notes','crm_tasks','deal_files','deal_documents','rv109_agent_expenses','rv_mail_connections','rv_mail_oauth_states','rv_mail_outbox','rv_mail_schedule') ORDER BY 1;
SELECT id,public FROM storage.buckets WHERE id='transaction-files';
-- Inventory privileged functions for subsequent review; names only, no secrets.
SELECT p.oid::regprocedure AS function_name, has_function_privilege('authenticated',p.oid,'EXECUTE') AS authenticated_execute, has_function_privilege('anon',p.oid,'EXECUTE') AS anon_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.prosecdef ORDER BY 1;
