CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='rv_meta_scheduler_secret' AND length(decrypted_secret)>=32) THEN RAISE EXCEPTION 'Existing scheduler secret missing from Vault'; END IF;
END $$;
SELECT cron.schedule('rv163c-meta-lead-sync','*/5 * * * *',$job$
 SELECT net.http_post(url:='https://ilrylxpsbjxeluiuleyk.supabase.co/functions/v1/meta-leads',headers:=jsonb_build_object('Content-Type','application/json','x-rv-scheduler',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='rv_meta_scheduler_secret' LIMIT 1)),body:='{"action":"auto_sync"}'::jsonb,timeout_milliseconds:=120000);
$job$);
