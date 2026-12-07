CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM vault.decrypted_secrets WHERE name='rv_lead_alert_worker_secret' AND length(decrypted_secret)>=32) THEN RAISE EXCEPTION 'Add dedicated lead alert worker secret to Vault first'; END IF;
END $$;
SELECT cron.schedule('rv167-lead-alerts','* * * * *',$job$
 SELECT net.http_post(url:='https://beige-pelican-746269.hostingersite.com/api/rv-lead-alerts/worker',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='rv_lead_alert_worker_secret' LIMIT 1)),body:='{}'::jsonb,timeout_milliseconds:=120000);
$job$);
