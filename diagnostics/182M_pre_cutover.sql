-- READ ONLY. No credential values or client emails are returned.
SELECT 'Old mailbox connections' AS item,count(*)::bigint AS total FROM public.rv_mail_connections
UNION ALL SELECT 'OAuth pending states',count(*) FROM public.rv_mail_oauth_states
UNION ALL SELECT 'Signing requests without new managed routing, still active',count(*) FROM public.sign_envelopes e LEFT JOIN public.rv182m_signvolt_transport m ON m.envelope_id=e.id WHERE m.envelope_id IS NULL AND e.status IN ('Sent','Completing')
UNION ALL SELECT 'Completed legacy requests with unconfirmed signer copy',count(*) FROM public.sign_envelopes e LEFT JOIN public.rv182m_signvolt_transport m ON m.envelope_id=e.id WHERE m.envelope_id IS NULL AND e.status='Completed' AND EXISTS (SELECT 1 FROM public.sign_recipients r WHERE r.envelope_id=e.id AND NOT EXISTS(SELECT 1 FROM public.sign_completed_deliveries d WHERE d.envelope_id=e.id AND lower(d.email)=lower(r.email) AND d.accepted_at IS NOT NULL))
UNION ALL SELECT 'Queued or processing scheduled messages',count(*) FROM public.rv_mail_schedule WHERE status IN ('queued','processing')
UNION ALL SELECT 'Unconfirmed bridge attempts',count(*) FROM public.rv_mail_bridge_attempts WHERE status IS DISTINCT FROM 'accepted';
