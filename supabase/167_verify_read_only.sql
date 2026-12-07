SELECT status,count(*) FROM public.rv167_lead_alerts GROUP BY status ORDER BY status;
SELECT jobid,jobname,schedule,active FROM cron.job WHERE jobname='rv167-lead-alerts';
