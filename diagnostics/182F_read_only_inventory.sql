-- Read-only. No credentials or content returned. Run separately if desired.
SELECT 'personal legacy connections' AS item,count(*) AS records FROM public.rv_mail_connections
UNION ALL SELECT 'brokerage legacy connections',count(*) FROM public.rv_brokerage_mailboxes
UNION ALL SELECT 'legacy personal OAuth states',count(*) FROM public.rv_mail_oauth_states
UNION ALL SELECT 'legacy brokerage OAuth states',count(*) FROM public.rv_brokerage_oauth_states
UNION ALL SELECT 'queued scheduled mail',count(*) FROM public.rv_mail_schedule WHERE status='queued';
-- Run this query separately to find an approved brokerage test ID:
-- SELECT DISTINCT brokerage_id FROM public.brokerage_members WHERE role='admin' ORDER BY brokerage_id;
