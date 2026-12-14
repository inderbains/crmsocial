-- DO NOT RUN AS PART OF INSTALLATION. BACK UP AND TEST FIRST.
-- After provider and application tests pass, pause jobs and incoming users, set
-- RV_LEGACY_MAIL_RETIRED=true on Hostinger, deploy, check managed mail and old routes,
-- verify provider audit logs, then explicitly change confirmed to true below.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE confirmed boolean:=false;
BEGIN
 IF NOT confirmed THEN RAISE EXCEPTION 'Blocked: change confirmed only after backup, cutover and all tests'; END IF;
 IF EXISTS(SELECT 1 FROM public.sign_envelopes e LEFT JOIN public.rv182m_signvolt_transport m ON m.envelope_id=e.id WHERE m.envelope_id IS NULL AND e.status IN ('Sent','Completing')) THEN RAISE EXCEPTION 'Active legacy signatures remain'; END IF;
 IF EXISTS(SELECT 1 FROM public.sign_envelopes e LEFT JOIN public.rv182m_signvolt_transport m ON m.envelope_id=e.id WHERE m.envelope_id IS NULL AND e.status='Completed' AND EXISTS(SELECT 1 FROM public.sign_recipients r WHERE r.envelope_id=e.id AND NOT EXISTS(SELECT 1 FROM public.sign_completed_deliveries d WHERE d.envelope_id=e.id AND lower(d.email)=lower(r.email) AND d.accepted_at IS NOT NULL))) THEN RAISE EXCEPTION 'Legacy completed signature delivery requires reconciliation'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv_mail_schedule WHERE status IN ('queued','processing')) OR EXISTS(SELECT 1 FROM public.rv_mail_outbox WHERE status IN ('pending','unknown')) OR EXISTS(SELECT 1 FROM public.rv_brokerage_mail_log WHERE status IN ('pending','unknown')) OR EXISTS(SELECT 1 FROM public.rv_mail_bridge_attempts WHERE status IS DISTINCT FROM 'accepted') THEN RAISE EXCEPTION 'Outstanding or uncertain email delivery requires reconciliation'; END IF;
 DELETE FROM public.rv_mail_oauth_states;
 DELETE FROM public.rv_brokerage_oauth_states;
 DELETE FROM public.rv_mail_connections;
 DELETE FROM public.rv_brokerage_mailboxes;
 -- No history, authentication users, brokerage memberships, Google sign-in or social media connections are deleted.
END $$;
COMMIT;
SELECT 'PASS - legacy mail-only credentials removed' AS result;
