-- Read-only catalog checks; no credential or email content returned.
WITH expected(name) AS (VALUES ('rv_mail_connections'),('rv_mail_oauth_states'),('rv_mail_outbox'),('rv_mail_bridge_attempts'),('rv_mail_schedule'),('rv_mail_connection_attempts'),('rv_brokerage_mailboxes'),('rv_brokerage_mail_log'),('rv_mail_marketing_preferences'),('rv_brokerage_oauth_states'))
SELECT e.name, c.oid IS NOT NULL AS present, c.relrowsecurity AS rls_enabled,
 CASE WHEN c.oid IS NOT NULL THEN has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') END AS anon_any_dml,
 CASE WHEN c.oid IS NOT NULL THEN has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') END AS authenticated_any_dml
FROM expected e LEFT JOIN pg_namespace n ON n.nspname='public' LEFT JOIN pg_class c ON c.relnamespace=n.oid AND c.relname=e.name ORDER BY e.name;
SELECT schemaname,tablename,policyname,roles,cmd FROM pg_policies WHERE schemaname='public' AND (tablename LIKE 'rv_mail_%' OR tablename LIKE 'rv_brokerage_mail%' OR tablename='rv_brokerage_oauth_states') ORDER BY tablename,policyname;
SELECT event_object_table,trigger_name,action_timing,event_manipulation FROM information_schema.triggers WHERE event_object_schema='public' AND trigger_name='rv_open_house_thank_you';
SELECT column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND ((table_name='open_house_events' AND column_name='auto_thank_you') OR (table_name='rv_mail_schedule' AND column_name IN ('claimed_at','open_house_checkin_id')) OR (table_name='rv_brokerage_mailboxes' AND column_name='provider')) ORDER BY column_name;
