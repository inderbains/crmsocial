-- Read-only inventory. Review in the current database before ANY identity migration.
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies where schemaname in ('public','storage') order by schemaname, tablename, policyname;
select n.nspname as schema, c.relname as relation, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as forced_rls
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','storage') and c.relkind in ('r','p','v','m') order by 1,2;
select routine_schema, routine_name, grantee, privilege_type
from information_schema.routine_privileges where routine_schema='public' and grantee in ('PUBLIC','anon','authenticated') order by 1,2,3;
select table_schema, table_name, grantee, privilege_type
from information_schema.role_table_grants where table_schema in ('public','storage') and grantee in ('PUBLIC','anon','authenticated') order by 1,2,3;
select n.nspname, p.proname, p.prosecdef, pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' order by 1,2;
