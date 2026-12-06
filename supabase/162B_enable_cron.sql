-- Run ONLY after creating matching secret in Edge Function secrets and Vault.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name='rv_meta_scheduler_secret' AND length(decrypted_secret)>=32) THEN RAISE EXCEPTION 'Create scheduler secret in Vault first'; END IF;
END $$;
SELECT cron.schedule('rv162b-meta-publishing','* * * * *', $job$
 SELECT net.http_post(url:='https://ilrylxpsbjxeluiuleyk.supabase.co/functions/v1/meta-publish', headers:=jsonb_build_object('Content-Type','application/json','x-rv-scheduler',(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='rv_meta_scheduler_secret' LIMIT 1)), body:='{}'::jsonb, timeout_milliseconds:=120000);
$job$);
