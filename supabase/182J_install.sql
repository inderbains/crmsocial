BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.rv182j_brokerage_inbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id) ON DELETE CASCADE,
 identity_id uuid NOT NULL REFERENCES public.rv_managed_sender_identities(id) ON DELETE CASCADE,
 provider_id uuid NOT NULL,
 recipient text NOT NULL, sender text NOT NULL, subject text NOT NULL, body text NOT NULL,
 attachment_count integer NOT NULL DEFAULT 0 CHECK(attachment_count>=0),
 received_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(identity_id,provider_id)
);
CREATE INDEX rv182j_brokerage_inbox_scope ON public.rv182j_brokerage_inbox(brokerage_id,identity_id,received_at DESC);
ALTER TABLE public.rv182j_brokerage_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182j_brokerage_inbox FROM PUBLIC,anon,authenticated,service_role;
-- Resolve each explicit recipient from the protected registry, never from a caller-supplied user or brokerage ID.
CREATE FUNCTION public.rv182j_receive(p_provider uuid,p_recipients text[],p_sender text,p_subject text,p_body text,p_attachments integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; inserted integer; total integer:=0;
BEGIN
 IF p_provider IS NULL OR coalesce(cardinality(p_recipients),0) NOT BETWEEN 1 AND 100 OR p_sender IS NULL OR length(p_sender)>500 OR p_subject IS NULL OR length(p_subject)>500 OR p_body IS NULL OR length(p_body)>100000 OR p_attachments IS NULL OR p_attachments NOT BETWEEN 0 AND 1000 THEN
  RAISE EXCEPTION 'Invalid incoming message';
 END IF;
 FOR s IN SELECT i.id,i.email,i.user_id,i.brokerage_id FROM public.rv_managed_sender_identities i
  WHERE i.active AND i.email=ANY(p_recipients) AND i.email LIKE '%@realvolt.ca'
  AND ((i.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=i.user_id AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=i.user_id AND a.status='Inactive'))
   OR (i.brokerage_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.brokerage_members m JOIN auth.users u ON u.id=m.user_id WHERE m.brokerage_id=i.brokerage_id AND m.role='admin' AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now()) AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=u.id AND a.status='Inactive') AND public.rv147_admin(u.id,i.brokerage_id))))
  ORDER BY i.id FOR SHARE OF i
 LOOP
  IF s.user_id IS NOT NULL THEN
   INSERT INTO public.rv182f_inbox(user_id,identity_id,provider_id,recipient,sender,subject,body,attachment_count)
   VALUES(s.user_id,s.id,p_provider,s.email,p_sender,p_subject,p_body,p_attachments) ON CONFLICT(identity_id,provider_id) DO NOTHING;
  ELSE
   INSERT INTO public.rv182j_brokerage_inbox(brokerage_id,identity_id,provider_id,recipient,sender,subject,body,attachment_count)
   VALUES(s.brokerage_id,s.id,p_provider,s.email,p_sender,p_subject,p_body,p_attachments) ON CONFLICT(identity_id,provider_id) DO NOTHING;
  END IF;
  GET DIAGNOSTICS inserted=ROW_COUNT; total:=total+inserted;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.rv182j_receive(uuid,text[],text,text,text,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182j_receive(uuid,text[],text,text,text,integer) TO service_role;
CREATE FUNCTION public.rv182j_shared_inbox(p_user uuid,p_brokerage uuid)
RETURNS TABLE(id uuid,recipient text,sender text,subject text,body text,attachment_count integer,received_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT m.id,m.recipient,m.sender,m.subject,m.body,m.attachment_count,m.received_at
 FROM public.rv182j_brokerage_inbox m JOIN public.rv_managed_sender_identities s ON s.id=m.identity_id AND s.brokerage_id=m.brokerage_id AND s.active
 JOIN auth.users u ON u.id=p_user
 WHERE m.brokerage_id=p_brokerage AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive')
 AND public.rv147_admin(p_user,p_brokerage)
 ORDER BY m.received_at DESC,m.id LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.rv182j_shared_inbox(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182j_shared_inbox(uuid,uuid) TO service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.rv182j_receive(uuid,text[],text,text,text,integer)','EXECUTE') OR has_function_privilege('anon','public.rv182j_shared_inbox(uuid,uuid)','EXECUTE') OR has_table_privilege('authenticated','public.rv182j_brokerage_inbox','SELECT') THEN RAISE EXCEPTION 'Unexpected client grants'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182j_shared_inbox('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000')) THEN RAISE EXCEPTION 'Unknown account authorized'; END IF;
END $$;
COMMIT;
SELECT 'PASS - managed inbound routing and shared brokerage inbox installed' AS result;
