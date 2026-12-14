-- 182D: owner-provisioned sending identity registry. Run as postgres in SQL Editor.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.rv_managed_sender_identities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE CHECK (email=lower(email) AND email ~ '^[a-z0-9]+([._-][a-z0-9]+)*@realvolt[.]ca$' AND length(email)<=76 AND split_part(email,'@',1) NOT IN ('notifications','admin','support','security','postmaster','abuse','billing','noreply','no-reply')),
 display_name text NOT NULL CHECK(length(btrim(display_name)) BETWEEN 1 AND 100 AND display_name !~ '[<>[:cntrl:]]'),
 user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
 brokerage_id uuid REFERENCES public.brokerages(id) ON DELETE CASCADE,
 active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((user_id IS NOT NULL) <> (brokerage_id IS NOT NULL))
);
ALTER TABLE public.rv_managed_sender_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv_managed_sender_identities FROM PUBLIC, anon, authenticated, service_role;
-- Only the database owner provisions identities. Server can call scoped RPCs, not edit registry.
CREATE FUNCTION public.rv182d_sender_options(p_user uuid) RETURNS TABLE(id uuid,email text,display_name text,kind text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT s.id,s.email,s.display_name,CASE WHEN s.user_id IS NOT NULL THEN 'personal' ELSE 'brokerage' END
 FROM public.rv_managed_sender_identities s
 JOIN auth.users u ON u.id=p_user
 WHERE s.active AND u.email_confirmed_at IS NOT NULL
 AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive')
 AND (s.user_id=p_user OR (s.brokerage_id IS NOT NULL AND public.rv147_admin(p_user,s.brokerage_id)))
 ORDER BY s.email;
$$;
REVOKE ALL ON FUNCTION public.rv182d_sender_options(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182d_sender_options(uuid) TO service_role;
CREATE FUNCTION public.rv182d_reserve_test(p_user uuid,p_identity uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; dest text; outbox_id uuid;
BEGIN
 SELECT o.* INTO s FROM public.rv182d_sender_options(p_user) o WHERE o.id=p_identity;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sender unavailable' USING ERRCODE='42501'; END IF;
 SELECT u.email INTO dest FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now());
 IF dest IS NULL THEN RAISE EXCEPTION 'Verified recipient unavailable' USING ERRCODE='42501'; END IF;
 outbox_id:=public.rv_mail_reserve(p_user,dest,'RealVolt managed sender test','This is a RealVolt managed sender identity test. No client information is included.',NULL,s.email);
 RETURN jsonb_build_object('id',outbox_id,'from',s.email,'name',s.display_name,'to',dest);
END $$;
REVOKE ALL ON FUNCTION public.rv182d_reserve_test(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182d_reserve_test(uuid,uuid) TO service_role;
DO $$
DECLARE pilot uuid:='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users WHERE id=pilot AND lower(email)='real2volt@gmail.com' AND email_confirmed_at IS NOT NULL AND (banned_until IS NULL OR banned_until<=now())) THEN RAISE EXCEPTION 'Approved test account unavailable'; END IF;
 INSERT INTO public.rv_managed_sender_identities(email,display_name,user_id) VALUES('info@realvolt.ca','RealVolt',pilot);
 IF (SELECT count(*) FROM public.rv182d_sender_options(pilot))<>1 THEN RAISE EXCEPTION 'Pilot identity unavailable'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182d_sender_options('00000000-0000-0000-0000-000000000000')) THEN RAISE EXCEPTION 'Unknown account received an identity'; END IF;
 IF has_table_privilege('authenticated','public.rv_managed_sender_identities','SELECT') OR has_table_privilege('authenticated','public.rv_managed_sender_identities','INSERT') OR has_function_privilege('authenticated','public.rv182d_sender_options(uuid)','EXECUTE') OR has_function_privilege('authenticated','public.rv182d_reserve_test(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected direct client permission'; END IF;
END $$;
COMMIT;
SELECT 'PASS - managed sender registry installed' AS result, 'info@realvolt.ca' AS test_sender;
