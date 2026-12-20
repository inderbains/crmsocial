-- Let authorized brokerage administrators claim one short shared RealVolt address.
-- The initial office address remains a receive-only alias of the same mailbox.
BEGIN;
CREATE TABLE IF NOT EXISTS public.rv218_brokerage_reply_aliases (
 identity_id uuid PRIMARY KEY REFERENCES public.rv_managed_sender_identities(id) ON DELETE CASCADE,
 email text NOT NULL UNIQUE CHECK(email ~ '^office-[0-9a-f]{32}@realvolt[.]ca$')
);
ALTER TABLE public.rv218_brokerage_reply_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv218_brokerage_reply_aliases FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rv218_brokerage_profile(p_user uuid,p_brokerage uuid,p_local text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; original text; desired text;
BEGIN
 IF NOT public.rv147_admin(p_user,p_brokerage) THEN RAISE EXCEPTION 'Brokerage administrator required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_brokerage::text,1821));
 SELECT i.* INTO STRICT s FROM public.rv_managed_sender_identities i WHERE i.brokerage_id=p_brokerage AND i.user_id IS NULL AND i.active FOR UPDATE;
 original:='office-'||replace(p_brokerage::text,'-','')||'@realvolt.ca';
 IF p_local IS NOT NULL THEN
  desired:=p_local||'@realvolt.ca';
  IF desired<>s.email THEN
   IF s.email<>original THEN RAISE EXCEPTION 'Existing shared address is preserved'; END IF;
   IF p_local !~ '^[a-z0-9]+([._-][a-z0-9]+)*$' OR length(p_local) NOT BETWEEN 3 AND 48 OR p_local ~ '^(agent-|office-)' OR p_local IN ('info','realvolt','notifications','admin','support','security','postmaster','abuse','billing','noreply','no-reply','signvolt','accounts','sales','help','root','webmaster','contact','mail','system') THEN RAISE EXCEPTION 'Address unavailable'; END IF;
   -- Both private and brokerage senders share the existing UNIQUE email constraint.
   INSERT INTO public.rv218_brokerage_reply_aliases(identity_id,email) VALUES(s.id,original);
   UPDATE public.rv_managed_sender_identities SET email=desired WHERE id=s.id AND active;
   s.email:=desired;
  END IF;
 END IF;
 RETURN jsonb_build_object('email',s.email,'canChoose',s.email=original);
END $$;
REVOKE ALL ON FUNCTION public.rv218_brokerage_profile(uuid,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv218_brokerage_profile(uuid,uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.rv182j_receive(p_provider uuid,p_recipients text[],p_sender text,p_subject text,p_body text,p_attachments integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; inserted integer; total integer:=0;
BEGIN
 IF p_provider IS NULL OR coalesce(cardinality(p_recipients),0) NOT BETWEEN 1 AND 100 OR p_sender IS NULL OR length(p_sender)>500 OR p_subject IS NULL OR length(p_subject)>500 OR p_body IS NULL OR length(p_body)>100000 OR p_attachments IS NULL OR p_attachments NOT BETWEEN 0 AND 1000 THEN
  RAISE EXCEPTION 'Invalid incoming message';
 END IF;
 FOR s IN SELECT i.id,CASE WHEN i.email=ANY(p_recipients) THEN i.email ELSE a.email END AS email,i.user_id,i.brokerage_id FROM public.rv_managed_sender_identities i
  LEFT JOIN public.rv218_brokerage_reply_aliases a ON a.identity_id=i.id AND i.brokerage_id IS NOT NULL AND i.user_id IS NULL
  WHERE i.active AND (i.email=ANY(p_recipients) OR a.email=ANY(p_recipients)) AND i.email LIKE '%@realvolt.ca'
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
COMMIT;
SELECT 'PASS - short shared brokerage address and retained reply alias installed' AS result;
