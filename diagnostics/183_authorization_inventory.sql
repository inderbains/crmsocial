-- RealVolt 181C.4E: read-only authorization inventory.
-- Run as postgres, export the single result grid as CSV.
-- No user records, secret values, or function bodies are returned.
-- Keep native Clerk database authentication disabled.
WITH policies AS (
 SELECT schemaname AS ns, tablename AS rel, policyname AS name,
   cmd, array_to_string(roles, ',') AS roles,
   concat_ws(' ',qual,with_check) AS expr
 FROM pg_policies WHERE schemaname IN ('public','storage')
), routines AS (
 SELECT n.nspname AS ns, p.oid::regprocedure::text AS name,
   p.prosecdef AS definer, has_function_privilege('authenticated',p.oid,'EXECUTE') AS can_exec,
   pg_get_functiondef(p.oid) AS expr
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname IN ('public','rv_platform_private','rv_clerk_stage_private')
   AND p.prokind IN ('f','p')
), results AS (
 SELECT '00_migration_check' AS category, 'public' AS schema_name,
 '181C.4D policy count' AS object_name, count(*)::text AS finding,
 CASE WHEN count(*)=10 THEN 'PASS' ELSE 'CHECK - expected 10' END AS notes
 FROM policies WHERE ns='public' AND rel IN ('agent_workspace_profiles','crm_contacts','deal_files')
 AND expr ILIKE '%rv_policy_user_uuid(%'
 UNION ALL
 SELECT '00_migration_check','public','181C.4D helper count',count(*)::text,
 CASE WHEN count(*)=4 THEN 'PASS' ELSE 'CHECK - expected 4' END
 FROM routines WHERE ns='public' AND expr ILIKE '%rv_policy_user_uuid(%'
 AND split_part(name,'(',1) IN ('current_brokerage','public.current_brokerage','is_brokerage_admin','public.is_brokerage_admin','guard_deal_update','public.guard_deal_update','log_transaction_change','public.log_transaction_change')
 UNION ALL
 SELECT '01_policy',ns,rel||' / '||name,
 CASE WHEN expr ~* 'auth\s*\.\s*uid\s*\(' THEN 'legacy UUID dependency'
 WHEN expr ILIKE '%rv_policy_user_uuid(%' THEN 'migrated resolver'
 WHEN expr ~* 'auth\s*\.\s*(jwt|role)\s*\(' THEN 'JWT/role dependency'
 ELSE 'review indirect or non-identity access' END,
 cmd||' | '||roles FROM policies
 UNION ALL
 SELECT '02_routine',ns,name,
 CASE WHEN expr ~* 'auth\s*\.\s*uid\s*\(' THEN 'legacy UUID dependency'
 WHEN expr ILIKE '%rv_policy_user_uuid(%' THEN 'resolver reference'
 ELSE 'JWT/role dependency' END,
 CASE WHEN definer THEN 'SECURITY DEFINER' ELSE 'SECURITY INVOKER' END||' | authenticated execute='||can_exec::text
 FROM routines WHERE expr ~* 'auth\s*\.\s*(uid|jwt|role)\s*\(' OR expr ILIKE '%rv_policy_user_uuid(%'
 UNION ALL
 SELECT '03_column_default',table_schema,table_name||'.'||column_name,'legacy UUID default','review inserts'
 FROM information_schema.columns WHERE table_schema IN ('public','storage') AND column_default ~* 'auth\s*\.\s*uid\s*\('
 UNION ALL
 SELECT '04_relation',n.nspname,c.relname,
 CASE WHEN c.relkind IN ('v','m') THEN 'view or materialized view' ELSE 'RLS disabled' END,
 'authenticated SELECT='||has_table_privilege('authenticated',c.oid,'SELECT')::text
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname IN ('public','storage') AND (c.relkind IN ('v','m') OR (c.relkind IN ('r','p') AND NOT c.relrowsecurity))
 AND (has_table_privilege('authenticated',c.oid,'SELECT') OR has_table_privilege('authenticated',c.oid,'INSERT') OR has_table_privilege('authenticated',c.oid,'UPDATE') OR has_table_privilege('authenticated',c.oid,'DELETE'))
)
SELECT * FROM results ORDER BY category,schema_name,object_name;
