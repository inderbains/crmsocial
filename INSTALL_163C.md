# RealVolt 163C — automatic Meta lead synchronization (pilot)
Prerequisite: deployed 163B, working manual lead import, existing matching RV_META_SCHEDULER_SECRET (Edge secrets) and rv_meta_scheduler_secret (Vault) from scheduled publishing.
1. Run supabase/163C_auto_sync.sql in SQL Editor.
2. From this extracted root, deploy: npx.cmd supabase functions deploy meta-leads --project-ref ilrylxpsbjxeluiuleyk --use-api --no-verify-jwt
3. Run supabase/163C_enable_cron.sql. It creates a separate five-minute job, preserving the publishing job.
4. Replace app/meta-lead-import.tsx in GitHub. Verify Hostinger build.
5. In Meta Lead Ads Testing Tool create a fresh test lead for the enabled Page. Do not click manual retrieve. Inspect automatic background synchronization status and diagnostics after a scheduled run. Verify contact and task. Test duplicate prevention and agent isolation before release.
The first scan starts at the existing route creation time (including previously missed leads since activation). Later complete scans overlap the previous scan by one hour; incomplete scans resume. Failed scans retry and do not advance the watermark. A bounded worker processes up to three Pages per invocation; busy or large queues can take more than five minutes. Only currently authorized forms returned by Meta are scanned. Re-enabling a Page can retrieve leads since its prior activation. No email notifications. Meta API restrictions, app review and commercial approval still apply. Full runtime testing is pending.
To pause polling without disabling webhooks: SELECT cron.unschedule('rv163c-meta-lead-sync');
