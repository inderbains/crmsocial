-- Shared mailbox read state; existing messages are preserved.
ALTER TABLE public.rv182j_brokerage_inbox ADD COLUMN IF NOT EXISTS read_at timestamptz;
CREATE OR REPLACE FUNCTION public.rv242_office_mail(p_user uuid,p_brokerage uuid,p_message uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; n bigint;
BEGIN
 IF NOT public.rv147_admin(p_user,p_brokerage)
 OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now()))
 OR EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive') THEN RETURN NULL; END IF;
 IF p_message IS NOT NULL THEN
  UPDATE public.rv182j_brokerage_inbox m SET read_at=coalesce(m.read_at,now())
  WHERE m.id=p_message AND m.brokerage_id=p_brokerage
  AND EXISTS(SELECT 1 FROM public.rv_managed_sender_identities i WHERE i.id=m.identity_id AND i.brokerage_id=m.brokerage_id AND i.active)
  RETURNING jsonb_build_object('id',m.id,'recipient',m.recipient,'sender',m.sender,'subject',m.subject,'body',m.body,'attachment_count',m.attachment_count,'received_at',m.received_at) INTO result;
  IF result IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('message',result);
 END IF;
 SELECT count(*) INTO n FROM public.rv182j_brokerage_inbox m JOIN public.rv_managed_sender_identities i ON i.id=m.identity_id AND i.brokerage_id=m.brokerage_id AND i.active
 WHERE m.brokerage_id=p_brokerage AND m.read_at IS NULL;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.received_at DESC,q.id),'[]'::jsonb) INTO result FROM (
  SELECT m.id,m.sender,m.subject,m.received_at FROM public.rv182j_brokerage_inbox m
  JOIN public.rv_managed_sender_identities i ON i.id=m.identity_id AND i.brokerage_id=m.brokerage_id AND i.active
  WHERE m.brokerage_id=p_brokerage AND m.read_at IS NULL ORDER BY m.received_at DESC,m.id LIMIT 100
 ) q;
 RETURN jsonb_build_object('items',result,'count',n);
END $$;
REVOKE ALL ON FUNCTION public.rv242_office_mail(uuid,uuid,uuid) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv242_office_mail(uuid,uuid,uuid) TO service_role;
