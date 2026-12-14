BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS public.rv182k_custom_senders (
 brokerage_id uuid PRIMARY KEY REFERENCES public.rv182f_domains(brokerage_id) ON DELETE RESTRICT,
 provider_id uuid NOT NULL UNIQUE,
 email text NOT NULL UNIQUE CHECK(email=lower(email) AND length(email)<=254 AND email ~ '^[a-z0-9]+([._-][a-z0-9]+)*@[a-z0-9.-]+[.][a-z]{2,63}$' AND length(split_part(email,'@',1))<=64 AND split_part(email,'@',2)<>'realvolt.ca' AND split_part(email,'@',2) NOT LIKE '%.realvolt.ca'),
 status text NOT NULL DEFAULT 'creating' CHECK(status IN ('creating','ready','review_required')),
 enabled boolean NOT NULL DEFAULT false,
 key_id uuid UNIQUE,
 key_ciphertext text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (NOT enabled OR status='ready'),
 CHECK (status<>'ready' OR (key_id IS NOT NULL AND key_ciphertext IS NOT NULL))
);
ALTER TABLE public.rv182k_custom_senders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182k_custom_senders FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.rv182k_custom_senders TO service_role;
-- Retain the existing RealVolt address for inbound mail and fallback selection.
-- If a custom sender is enabled but its domain is no longer verified, fail closed.
CREATE OR REPLACE FUNCTION public.rv182g_brokerage_sender(p_user uuid,p_brokerage uuid)
RETURNS TABLE(id uuid,email text,display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT s.id,CASE WHEN c.enabled THEN c.email ELSE s.email END,s.display_name
 FROM public.rv_managed_sender_identities s
 LEFT JOIN public.rv182k_custom_senders c ON c.brokerage_id=s.brokerage_id
 LEFT JOIN public.rv182f_domains d ON d.brokerage_id=s.brokerage_id
 WHERE s.active AND s.brokerage_id=p_brokerage AND s.user_id IS NULL
 AND public.rv147_admin(p_user,p_brokerage)
 AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now()))
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive')
 AND (NOT coalesce(c.enabled,false) OR (c.status='ready' AND d.state='verified' AND d.provider_id=c.provider_id AND split_part(c.email,'@',2)=d.domain))
 ORDER BY s.email;
$$;
REVOKE ALL ON FUNCTION public.rv182g_brokerage_sender(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182g_brokerage_sender(uuid,uuid) TO service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.rv182k_custom_senders','SELECT') OR has_table_privilege('anon','public.rv182k_custom_senders','INSERT') OR has_function_privilege('authenticated','public.rv182g_brokerage_sender(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected client grants'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182g_brokerage_sender('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000')) THEN RAISE EXCEPTION 'Unauthorized brokerage access'; END IF;
END $$;
COMMIT;
SELECT 'PASS - custom brokerage sender registry installed' AS result;
