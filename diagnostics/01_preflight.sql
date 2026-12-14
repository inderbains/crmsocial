-- Read only, counts only: no passwords, API keys, recipients or email bodies.
SELECT 'Legacy personal mailbox credentials' AS item,count(*)::bigint AS total FROM public.rv_mail_connections
UNION ALL SELECT 'Legacy brokerage mailbox credentials',count(*) FROM public.rv_brokerage_mailboxes
UNION ALL SELECT 'Legacy personal OAuth states',count(*) FROM public.rv_mail_oauth_states
UNION ALL SELECT 'Legacy brokerage OAuth states',count(*) FROM public.rv_brokerage_oauth_states
UNION ALL SELECT 'Active legacy sign requests',count(*) FROM public.sign_envelopes e LEFT JOIN public.rv182m_signvolt_transport m ON m.envelope_id=e.id WHERE m.envelope_id IS NULL AND e.status IN ('Sent','Completing')
UNION ALL SELECT 'Legacy completed requests with missing signer delivery confirmation',count(*) FROM public.sign_envelopes e LEFT JOIN public.rv182m_signvolt_transport m ON m.envelope_id=e.id WHERE m.envelope_id IS NULL AND e.status='Completed' AND EXISTS(SELECT 1 FROM public.sign_recipients r WHERE r.envelope_id=e.id AND NOT EXISTS(SELECT 1 FROM public.sign_completed_deliveries d WHERE d.envelope_id=e.id AND lower(d.email)=lower(r.email) AND d.accepted_at IS NOT NULL))
UNION ALL SELECT 'Scheduled mail queued or processing',count(*) FROM public.rv_mail_schedule WHERE status IN ('queued','processing')
UNION ALL SELECT 'Unconfirmed personal sends',count(*) FROM public.rv_mail_outbox WHERE status IN ('pending','unknown')
UNION ALL SELECT 'Unconfirmed shared sends',count(*) FROM public.rv_brokerage_mail_log WHERE status IN ('pending','unknown')
UNION ALL SELECT 'Unconfirmed server bridge attempts',count(*) FROM public.rv_mail_bridge_attempts WHERE status IS DISTINCT FROM 'accepted'
UNION ALL SELECT 'Managed personal and office identities',count(*) FROM public.rv_managed_sender_identities WHERE active
UNION ALL SELECT 'Custom receiving approvals',count(*) FROM public.rv182n_receiving_approval
UNION ALL SELECT 'Sent file archive records',count(*) FROM public.rv182n_sent_files;
