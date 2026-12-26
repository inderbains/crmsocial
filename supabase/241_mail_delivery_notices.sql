-- Additive, service-only webhook helpers. No existing mailbox or DNS is changed.
CREATE OR REPLACE FUNCTION public.rv241_record_delivery_failure(p_provider uuid,p_recipients text[],p_kind text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 n bigint; private_message public.rv_mail_outbox%ROWTYPE; office_message public.rv_brokerage_mail_log%ROWTYPE;
 notice text;
BEGIN
 IF p_provider IS NULL OR coalesce(cardinality(p_recipients),0) NOT BETWEEN 1 AND 20 OR p_kind IS NULL OR p_kind NOT IN ('bounced','failed','suppressed') THEN RETURN 'invalid'; END IF;
 SELECT count(*) INTO n FROM (
  SELECT id FROM public.rv_mail_outbox WHERE provider_id=p_provider::text AND lower(recipient)=ANY(p_recipients)
  UNION ALL SELECT id FROM public.rv_brokerage_mail_log WHERE provider_id=p_provider::text AND lower(recipient)=ANY(p_recipients)
 ) matches;
 IF n=0 THEN RETURN 'not_found'; END IF;
 IF n<>1 THEN RETURN 'ambiguous'; END IF;
 notice:=CASE p_kind WHEN 'bounced' THEN 'The receiving mail server rejected your message.' WHEN 'suppressed' THEN 'The email provider blocked sending to this recipient.' ELSE 'The email provider reported a delivery failure.' END;
 SELECT * INTO private_message FROM public.rv_mail_outbox WHERE provider_id=p_provider::text AND lower(recipient)=ANY(p_recipients) FOR UPDATE;
 IF FOUND THEN
  UPDATE public.rv_mail_outbox SET status='failed' WHERE id=private_message.id;
  INSERT INTO public.rv182f_inbox(user_id,identity_id,provider_id,recipient,sender,subject,body,attachment_count)
  SELECT private_message.user_id,i.id,p_provider,private_message.sender,'mailer-daemon@realvolt.ca',
   left('Delivery failed: '||private_message.subject,500),
   notice||E'\n\nRecipient: '||private_message.recipient||E'\nSubject: '||private_message.subject||E'\n\nCheck the recipient address before sending again.',0
  FROM public.rv_managed_sender_identities i WHERE i.user_id=private_message.user_id AND i.brokerage_id IS NULL AND i.active
  ON CONFLICT(identity_id,provider_id) DO NOTHING;
  RETURN 'recorded';
 END IF;
 SELECT * INTO office_message FROM public.rv_brokerage_mail_log WHERE provider_id=p_provider::text AND lower(recipient)=ANY(p_recipients) FOR UPDATE;
 IF NOT FOUND THEN RETURN 'not_found'; END IF;
 UPDATE public.rv_brokerage_mail_log SET status='failed' WHERE id=office_message.id;
 INSERT INTO public.rv182j_brokerage_inbox(brokerage_id,identity_id,provider_id,recipient,sender,subject,body,attachment_count)
 SELECT office_message.brokerage_id,i.id,p_provider,office_message.sender,'mailer-daemon@realvolt.ca',
  left('Delivery failed: '||office_message.subject,500),
  notice||E'\n\nRecipient: '||office_message.recipient||E'\nSubject: '||office_message.subject||E'\n\nCheck the recipient address before sending again.',0
 FROM public.rv_managed_sender_identities i WHERE i.brokerage_id=office_message.brokerage_id AND i.user_id IS NULL AND i.active
 ON CONFLICT(identity_id,provider_id) DO NOTHING;
 RETURN 'recorded';
END $$;
REVOKE ALL ON FUNCTION public.rv241_record_delivery_failure(uuid,text[],text) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv241_record_delivery_failure(uuid,text[],text) TO service_role;

-- Identify only eligible, already assigned custom mailboxes for automatic receiving verification.
-- Actual MX, provider capabilities, ownership, and approval authorization are rechecked by the server.
CREATE OR REPLACE FUNCTION public.rv241_pending_incoming_domains(p_addresses text[])
RETURNS TABLE(approver uuid,brokerage_id uuid,domain text,ownership_token text,provider_id uuid,state text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT d.user_id,NULL::uuid,d.domain,d.ownership_token,d.provider_id,d.state
 FROM public.rv182k2_personal_domains d JOIN auth.users u ON u.id=d.user_id
 WHERE cardinality(p_addresses) BETWEEN 1 AND 20 AND d.email=ANY(p_addresses) AND d.state='verified' AND d.sender_state='ready'
 AND d.provider_id IS NOT NULL AND NOT public.rv182n_receiving_status(d.domain,d.provider_id)
 AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT 1 FROM public.office_agents o WHERE o.user_id=d.user_id AND o.status='Inactive')
 AND NOT EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.user_id=d.user_id)
 AND EXISTS(SELECT 1 FROM public.rv_managed_sender_identities i WHERE i.user_id=d.user_id AND i.active)
 UNION ALL
 SELECT admin.user_id,d.brokerage_id,d.domain,d.ownership_token,d.provider_id,d.state
 FROM public.rv182f_domains d JOIN public.rv182k_custom_senders c ON c.brokerage_id=d.brokerage_id AND c.provider_id=d.provider_id AND c.status='ready'
 JOIN LATERAL (
  SELECT m.user_id FROM public.brokerage_members m JOIN auth.users u ON u.id=m.user_id
  WHERE m.brokerage_id=d.brokerage_id AND public.rv147_admin(m.user_id,d.brokerage_id)
   AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
   AND NOT EXISTS(SELECT 1 FROM public.office_agents o WHERE o.user_id=m.user_id AND o.status='Inactive')
  ORDER BY m.user_id LIMIT 1
 ) admin ON true
 WHERE cardinality(p_addresses) BETWEEN 1 AND 20 AND d.state='verified' AND d.provider_id IS NOT NULL
 AND NOT public.rv182n_receiving_status(d.domain,d.provider_id)
 AND EXISTS(SELECT 1 FROM public.rv_managed_sender_identities i WHERE i.brokerage_id=d.brokerage_id AND i.active)
 AND (c.email=ANY(p_addresses) OR EXISTS(SELECT 1 FROM public.rv235_agent_mailboxes a
  WHERE a.brokerage_id=d.brokerage_id AND a.provider_id=d.provider_id AND a.email=ANY(p_addresses)
   AND a.revoked_at IS NULL AND public.rv235_active_agent(a.user_id,a.brokerage_id)));
$$;
REVOKE ALL ON FUNCTION public.rv241_pending_incoming_domains(text[]) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv241_pending_incoming_domains(text[]) TO service_role;
