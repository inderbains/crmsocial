BEGIN;
SET LOCAL lock_timeout='5s';
ALTER TABLE public.rv_mail_outbox ADD COLUMN IF NOT EXISTS provider_id text;
ALTER TABLE public.rv_brokerage_mail_log ADD COLUMN IF NOT EXISTS provider_id text;
ALTER TABLE public.rv_brokerage_mail_log ADD COLUMN IF NOT EXISTS body text;
CREATE TABLE IF NOT EXISTS public.rv182n_sent_files (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 personal_id uuid REFERENCES public.rv_mail_outbox(id) ON DELETE CASCADE,
 brokerage_id uuid REFERENCES public.rv_brokerage_mail_log(id) ON DELETE CASCADE,
 position integer NOT NULL CHECK(position BETWEEN 0 AND 23),
 filename text NOT NULL CHECK(length(filename) BETWEEN 1 AND 180 AND filename ~ '^[A-Za-z0-9._-]+$'),
 content text NOT NULL CHECK(length(content) BETWEEN 1 AND 14000000),
 size integer NOT NULL CHECK(size BETWEEN 1 AND 10485760),
 CHECK ((personal_id IS NULL) <> (brokerage_id IS NULL)),
 UNIQUE(personal_id,position), UNIQUE(brokerage_id,position)
);
ALTER TABLE public.rv182n_sent_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182n_sent_files FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.rv182n_archive_files(p_personal uuid,p_brokerage uuid,p_files jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE f record; b bytea; n int:=0; total bigint:=0;
BEGIN
 IF (p_personal IS NULL)=(p_brokerage IS NULL) OR jsonb_typeof(p_files) IS DISTINCT FROM 'array' OR jsonb_array_length(p_files) NOT BETWEEN 1 AND 24 THEN RAISE EXCEPTION 'Invalid archive request'; END IF;
 IF p_personal IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.rv_mail_outbox WHERE id=p_personal AND status='pending' FOR UPDATE) THEN RAISE EXCEPTION 'Pending personal message required'; END IF;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.rv_brokerage_mail_log WHERE id=p_brokerage AND status='pending' FOR UPDATE) THEN RAISE EXCEPTION 'Pending brokerage message required'; END IF;
 END IF;
 FOR f IN SELECT * FROM jsonb_to_recordset(p_files) AS x(position int,filename text,content text) LOOP
  IF f.content IS NULL OR length(f.content)>14000000 OR f.content !~ '^[A-Za-z0-9+/]+={0,2}$' THEN RAISE EXCEPTION 'Invalid file encoding'; END IF;
  b:=decode(f.content,'base64');total:=total+octet_length(b);
  IF total>10485760 OR octet_length(b)=0 THEN RAISE EXCEPTION 'Archive exceeds message limit'; END IF;
  INSERT INTO public.rv182n_sent_files(personal_id,brokerage_id,position,filename,content,size) VALUES(p_personal,p_brokerage,f.position,f.filename,f.content,octet_length(b));
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;
CREATE OR REPLACE FUNCTION public.rv182n_can_read_sent(p_user uuid,p_message uuid,p_shared boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now()))
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive')
 AND CASE WHEN p_shared THEN EXISTS(SELECT 1 FROM public.rv_brokerage_mail_log m WHERE m.id=p_message AND public.rv147_admin(p_user,m.brokerage_id))
 ELSE EXISTS(SELECT 1 FROM public.rv_mail_outbox m WHERE m.id=p_message AND m.user_id=p_user) END;
$$;
CREATE OR REPLACE FUNCTION public.rv182n_sent_file_list(p_user uuid,p_message uuid,p_shared boolean)
RETURNS TABLE(id uuid,filename text,size integer) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT f.id,f.filename,f.size FROM public.rv182n_sent_files f
 WHERE public.rv182n_can_read_sent(p_user,p_message,p_shared) AND CASE WHEN p_shared THEN f.brokerage_id=p_message ELSE f.personal_id=p_message END
 ORDER BY f.position;
$$;
CREATE OR REPLACE FUNCTION public.rv182n_sent_file_download(p_user uuid,p_message uuid,p_shared boolean,p_file uuid)
RETURNS TABLE(filename text,content text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT f.filename,f.content FROM public.rv182n_sent_files f WHERE f.id=p_file AND public.rv182n_can_read_sent(p_user,p_message,p_shared)
 AND CASE WHEN p_shared THEN f.brokerage_id=p_message ELSE f.personal_id=p_message END;
$$;
REVOKE ALL ON FUNCTION public.rv182n_archive_files(uuid,uuid,jsonb),public.rv182n_can_read_sent(uuid,uuid,boolean),public.rv182n_sent_file_list(uuid,uuid,boolean),public.rv182n_sent_file_download(uuid,uuid,boolean,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv182n_archive_files(uuid,uuid,jsonb),public.rv182n_sent_file_list(uuid,uuid,boolean),public.rv182n_sent_file_download(uuid,uuid,boolean,uuid) TO service_role;
-- Platform receiving approval is separate from outbound selection. No automatic MX changes.
CREATE TABLE IF NOT EXISTS public.rv182n_receiving_approval (
 domain text PRIMARY KEY,
 provider_id uuid NOT NULL UNIQUE,
 approved_at timestamptz NOT NULL DEFAULT now(),
 CHECK(domain=lower(domain) AND domain<>'realvolt.ca' AND domain NOT LIKE '%.realvolt.ca')
);
ALTER TABLE public.rv182n_receiving_approval ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182n_receiving_approval FROM PUBLIC,anon,authenticated,service_role;
-- An approved domain must still have an active exact mailbox and verified, matching ownership record.
CREATE OR REPLACE FUNCTION public.rv182n_custom_receive_candidates(p_addresses text[])
RETURNS TABLE(identity_id uuid,owner_id uuid,brokerage_id uuid,email text,domain text,ownership_token text,provider_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT i.id,i.user_id,NULL::uuid,d.email,d.domain,d.ownership_token,d.provider_id
 FROM public.rv182k2_personal_domains d JOIN public.rv182n_receiving_approval a ON a.domain=d.domain AND a.provider_id=d.provider_id
 JOIN public.rv_managed_sender_identities i ON i.user_id=d.user_id AND i.active
 JOIN auth.users u ON u.id=d.user_id
 WHERE d.email=ANY(p_addresses) AND d.state='verified' AND d.sender_state='ready' AND split_part(d.email,'@',2)=d.domain
 AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT 1 FROM public.office_agents o WHERE o.user_id=u.id AND o.status='Inactive')
 AND NOT EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.user_id=u.id)
 UNION ALL
 SELECT i.id,d.brokerage_id,d.brokerage_id,c.email,d.domain,d.ownership_token,d.provider_id
 FROM public.rv182f_domains d JOIN public.rv182n_receiving_approval a ON a.domain=d.domain AND a.provider_id=d.provider_id
 JOIN public.rv182k_custom_senders c ON c.brokerage_id=d.brokerage_id AND c.provider_id=d.provider_id AND c.status='ready'
 JOIN public.rv_managed_sender_identities i ON i.brokerage_id=d.brokerage_id AND i.active
 WHERE c.email=ANY(p_addresses) AND d.state='verified' AND split_part(c.email,'@',2)=d.domain
 AND EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.brokerage_id=d.brokerage_id AND m.role='admin' AND public.rv147_admin(m.user_id,d.brokerage_id));
$$;
CREATE OR REPLACE FUNCTION public.rv182n_receive(p_provider uuid,p_recipients text[],p_custom text[],p_sender text,p_subject text,p_body text,p_attachments integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; total int:=0; inserted int;
BEGIN
 IF p_provider IS NULL OR coalesce(cardinality(p_recipients),0)+coalesce(cardinality(p_custom),0) NOT BETWEEN 1 AND 20 OR p_sender IS NULL OR length(p_sender)>500 OR p_subject IS NULL OR length(p_subject)>500 OR p_body IS NULL OR length(p_body)>100000 OR p_attachments IS NULL OR p_attachments NOT BETWEEN 0 AND 1000 THEN RAISE EXCEPTION 'Invalid incoming message'; END IF;
 IF coalesce(cardinality(p_recipients),0)>0 THEN total:=public.rv182j_receive(p_provider,p_recipients,p_sender,p_subject,p_body,p_attachments); END IF;
 FOR s IN SELECT * FROM public.rv182n_custom_receive_candidates(p_custom) LOOP
  IF s.brokerage_id IS NULL THEN
   INSERT INTO public.rv182f_inbox(user_id,identity_id,provider_id,recipient,sender,subject,body,attachment_count) VALUES(s.owner_id,s.identity_id,p_provider,s.email,p_sender,p_subject,p_body,p_attachments) ON CONFLICT(identity_id,provider_id) DO NOTHING;
  ELSE
   INSERT INTO public.rv182j_brokerage_inbox(brokerage_id,identity_id,provider_id,recipient,sender,subject,body,attachment_count) VALUES(s.brokerage_id,s.identity_id,p_provider,s.email,p_sender,p_subject,p_body,p_attachments) ON CONFLICT(identity_id,provider_id) DO NOTHING;
  END IF;
  GET DIAGNOSTICS inserted=ROW_COUNT;total:=total+inserted;
 END LOOP;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.rv182n_custom_receive_candidates(text[]),public.rv182n_receive(uuid,text[],text[],text,text,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv182n_custom_receive_candidates(text[]),public.rv182n_receive(uuid,text[],text[],text,text,text,integer) TO service_role;
CREATE OR REPLACE FUNCTION public.rv182n_receiving_status(p_domain text,p_provider uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.rv182n_receiving_approval a WHERE a.domain=p_domain AND a.provider_id=p_provider);
$$;
CREATE OR REPLACE FUNCTION public.rv182n_approve_receiving(p_user uuid,p_brokerage uuid,p_domain text,p_provider uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) OR EXISTS(SELECT 1 FROM public.office_agents o WHERE o.user_id=p_user AND o.status='Inactive') THEN RETURN false; END IF;
 IF p_brokerage IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=p_user) OR NOT EXISTS(SELECT 1 FROM public.rv182k2_personal_domains d JOIN public.rv_managed_sender_identities i ON i.user_id=d.user_id AND i.active WHERE d.user_id=p_user AND d.domain=p_domain AND d.provider_id=p_provider AND d.state='verified' AND d.sender_state='ready') THEN RETURN false; END IF;
 ELSE
  IF NOT public.rv147_admin(p_user,p_brokerage) OR NOT EXISTS(SELECT 1 FROM public.rv182f_domains d JOIN public.rv182k_custom_senders c ON c.brokerage_id=d.brokerage_id AND c.provider_id=d.provider_id AND c.status='ready' JOIN public.rv_managed_sender_identities i ON i.brokerage_id=d.brokerage_id AND i.active WHERE d.brokerage_id=p_brokerage AND d.domain=p_domain AND d.provider_id=p_provider AND d.state='verified') THEN RETURN false; END IF;
 END IF;
 INSERT INTO public.rv182n_receiving_approval(domain,provider_id) VALUES(p_domain,p_provider) ON CONFLICT(domain) DO NOTHING;
 RETURN public.rv182n_receiving_status(p_domain,p_provider);
END $$;
REVOKE ALL ON FUNCTION public.rv182n_receiving_status(text,uuid),public.rv182n_approve_receiving(uuid,uuid,text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv182n_receiving_status(text,uuid),public.rv182n_approve_receiving(uuid,uuid,text,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.rv182n_pending_receive(p_addresses text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.rv182k2_personal_domains d WHERE d.email=ANY(p_addresses) AND d.sender_state='ready' AND NOT EXISTS(SELECT 1 FROM public.rv182n_receiving_approval a WHERE a.domain=d.domain AND a.provider_id=d.provider_id))
 OR EXISTS(SELECT 1 FROM public.rv182k_custom_senders c JOIN public.rv182f_domains d ON d.brokerage_id=c.brokerage_id AND d.provider_id=c.provider_id WHERE c.email=ANY(p_addresses) AND c.status='ready' AND NOT EXISTS(SELECT 1 FROM public.rv182n_receiving_approval a WHERE a.domain=d.domain AND a.provider_id=d.provider_id));
$$;
REVOKE ALL ON FUNCTION public.rv182n_pending_receive(text[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv182n_pending_receive(text[]) TO service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.rv182n_sent_files','SELECT') OR has_table_privilege('anon','public.rv182n_receiving_approval','INSERT') OR has_function_privilege('authenticated','public.rv182n_sent_file_download(uuid,uuid,boolean,uuid)','EXECUTE') OR has_function_privilege('authenticated','public.rv182n_receive(uuid,text[],text[],text,text,text,integer)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected client access'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182n_sent_file_list('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000',false)) THEN RAISE EXCEPTION 'Unexpected attachment access'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182n_custom_receive_candidates(ARRAY['not-an-assigned-mailbox@invalid.example'])) THEN RAISE EXCEPTION 'Unexpected mailbox access'; END IF;
END $$;
COMMIT;
SELECT 'PASS - private Sent attachments, provider IDs and custom receiving routing installed' AS result;
