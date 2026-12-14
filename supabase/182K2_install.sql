BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE IF NOT EXISTS public.rv182k2_personal_domains (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
 domain text NOT NULL UNIQUE CHECK(domain=lower(domain) AND length(domain)<=253 AND domain<>'realvolt.ca' AND domain NOT LIKE '%.realvolt.ca'),
 ownership_token text NOT NULL,
 provider_id uuid UNIQUE,
 state text NOT NULL DEFAULT 'ownership_pending' CHECK(state IN ('ownership_pending','creating','registered','verified','review_required')),
 email text UNIQUE,
 key_id uuid UNIQUE,
 key_ciphertext text,
 sender_state text NOT NULL DEFAULT 'none' CHECK(sender_state IN ('none','creating','ready','review_required')),
 enabled boolean NOT NULL DEFAULT false,
 CHECK(NOT enabled OR sender_state='ready'),
 CHECK(sender_state<>'ready' OR (provider_id IS NOT NULL AND email IS NOT NULL AND key_id IS NOT NULL AND key_ciphertext IS NOT NULL)),
 CHECK(email IS NULL OR (email=lower(email) AND split_part(email,'@',2)=domain AND length(email)<=254 AND email ~ '^[a-z0-9]+([._-][a-z0-9]+)*@[a-z0-9.-]+[.][a-z]{2,63}$'))
);
ALTER TABLE public.rv182k2_personal_domains ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182k2_personal_domains FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.rv182k2_personal_domains TO service_role;
-- Globally reserve new domain claims across the two registries. Existing claims stay intact.
CREATE OR REPLACE FUNCTION public.rv182k2_guard_domain() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.domain,182502));
 IF TG_TABLE_NAME='rv182k2_personal_domains' THEN
  IF EXISTS(SELECT 1 FROM public.rv182f_domains b WHERE b.domain=NEW.domain) THEN RAISE EXCEPTION 'Domain already assigned'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM public.rv182k2_personal_domains p WHERE p.domain=NEW.domain) THEN RAISE EXCEPTION 'Domain already assigned'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv182k2_guard_domain() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv182k2_guard_domain ON public.rv182k2_personal_domains;
CREATE TRIGGER rv182k2_guard_domain BEFORE INSERT OR UPDATE OF domain ON public.rv182k2_personal_domains FOR EACH ROW EXECUTE FUNCTION public.rv182k2_guard_domain();
DROP TRIGGER IF EXISTS rv182k2_guard_domain ON public.rv182f_domains;
CREATE TRIGGER rv182k2_guard_domain BEFORE INSERT OR UPDATE OF domain ON public.rv182f_domains FOR EACH ROW EXECUTE FUNCTION public.rv182k2_guard_domain();
CREATE OR REPLACE FUNCTION public.rv182k2_profile(p_user uuid,p_local text,p_name text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s record; addr text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.rv182d_sender_options(p_user) o WHERE o.kind='personal') THEN RAISE EXCEPTION 'Personal sender unavailable' USING ERRCODE='42501'; END IF;
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100 OR p_name ~ '[<>[:cntrl:]]' THEN RAISE EXCEPTION 'Invalid display name'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,1821));
 SELECT * INTO STRICT s FROM public.rv_managed_sender_identities WHERE user_id=p_user AND active FOR UPDATE;
 addr:=s.email;
 IF p_local IS NOT NULL AND p_local||'@realvolt.ca'<>s.email THEN
  IF s.email<>'agent-'||replace(p_user::text,'-','')||'@realvolt.ca' THEN RAISE EXCEPTION 'Existing address is preserved; contact support for changes'; END IF;
  IF p_local !~ '^[a-z0-9]+([._-][a-z0-9]+)*$' OR length(p_local) NOT BETWEEN 3 AND 48 OR p_local ~ '^(agent-|office-)' OR p_local IN ('info','realvolt','notifications','admin','support','security','postmaster','abuse','billing','noreply','no-reply','signvolt','accounts','sales','help','root','webmaster','contact','mail','system') THEN RAISE EXCEPTION 'Address unavailable'; END IF;
  IF EXISTS(SELECT 1 FROM public.rv_mail_outbox WHERE user_id=p_user) OR EXISTS(SELECT 1 FROM public.rv_mail_schedule WHERE user_id=p_user) OR EXISTS(SELECT 1 FROM public.rv182f_inbox WHERE user_id=p_user) THEN RAISE EXCEPTION 'Mailbox has history; address cannot be changed automatically'; END IF;
  addr:=p_local||'@realvolt.ca';
 END IF;
 UPDATE public.rv_managed_sender_identities SET email=addr,display_name=btrim(p_name) WHERE id=s.id AND user_id=p_user AND active;
 RETURN addr;
END $$;
REVOKE ALL ON FUNCTION public.rv182k2_profile(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182k2_profile(uuid,text,text) TO service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.rv182k2_personal_domains','SELECT') OR has_function_privilege('authenticated','public.rv182k2_profile(uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected client access'; END IF;
 BEGIN
  PERFORM public.rv182k2_profile('00000000-0000-0000-0000-000000000000','test','Test');
  RAISE EXCEPTION 'Unauthorized profile operation';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
COMMIT;
SELECT 'PASS - personal email settings and domain registry installed' AS result;
