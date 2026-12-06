SELECT jobid, jobname, schedule, active FROM cron.job WHERE jobname='rv163c-meta-lead-sync';
SELECT page_id,status,detail,last_attempt_at,last_success_at FROM public.rv163c_sync_state ORDER BY last_attempt_at DESC;
