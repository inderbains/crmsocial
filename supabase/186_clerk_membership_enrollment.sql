-- Update 186: staged Clerk membership enrollment using native Supabase OAuth sessions.
-- Apply in a test database first. No existing roles, policies, subscriptions or identities are changed.
BEGIN;
CREATE SCHEMA IF NOT EXISTS rv_clerk_membership_private;
REVOKE ALL ON SCHEMA rv_clerk_membership_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS rv_clerk_membership_private.enrollments (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 clerk_subject text NOT NULL UNIQUE,
 plan text NOT NULL CHECK (plan IN ('agent','brokerage')),
 brokerage_id uuid REFERENCES public.brokerages(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((plan='agent' AND brokerage_id IS NULL) OR (plan='brokerage' AND brokerage_id IS NOT NULL))
);
ALTER TABLE rv_clerk_membership_private.enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_clerk_membership_private.enrollments FROM PUBLIC, anon, authenticated;

-- Provider identity is read from auth.identities, never from mutable user_metadata.
-- Fail closed if the configured provider does not persist a verified email claim.
CREATE OR REPLACE FUNCTION public.rv_clerk_membership_status_186()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; subject text; matches integer; e rv_clerk_membership_private.enrollments;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 IF NOT FOUND OR u.email_confirmed_at IS NULL OR coalesce(u.banned_until>now(),false) OR nullif(u.email,'') IS NULL THEN
   RAISE EXCEPTION 'Verified account required' USING ERRCODE='42501';
 END IF;
 SELECT count(*),min(i.provider_id) INTO matches,subject FROM auth.identities i
 WHERE i.user_id=u.id AND i.provider='custom:clerk-realvolt'
 AND i.provider_id ~ '^user_[A-Za-z0-9]+$'
 AND i.identity_data->>'sub'=i.provider_id
 AND i.identity_data->>'email_verified'='true'
 AND lower(i.identity_data->>'email')=lower(u.email);
 IF matches<>1 THEN RAISE EXCEPTION 'Verified Clerk identity required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM rv_platform_private.admins WHERE user_id=u.id)
 OR EXISTS(SELECT 1 FROM rv_platform_private.account_reviews WHERE user_id=u.id) THEN
  RAISE EXCEPTION 'Account requires platform review' USING ERRCODE='42501';
 END IF;
 SELECT * INTO e FROM rv_clerk_membership_private.enrollments WHERE user_id=u.id;
 IF FOUND THEN
   IF e.clerk_subject<>subject THEN RAISE EXCEPTION 'Identity mismatch' USING ERRCODE='42501'; END IF;
   IF e.plan='brokerage' AND NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=u.id AND brokerage_id=e.brokerage_id AND role='admin') THEN
    RAISE EXCEPTION 'Brokerage membership requires review' USING ERRCODE='42501';
   END IF;
   RETURN jsonb_build_object('state','active','subject',subject,'plan',e.plan,'brokerage_id',e.brokerage_id);
 END IF;
 -- Do not turn existing agents, reserved invitations or paid accounts into new members.
 IF NOT public.rv_brokerage_eligible_093(u.email) THEN
  RETURN jsonb_build_object('state','review','subject',subject);
 END IF;
 RETURN jsonb_build_object('state','new','subject',subject);
END $$;
REVOKE ALL ON FUNCTION public.rv_clerk_membership_status_186() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv_clerk_membership_status_186() TO authenticated;

CREATE OR REPLACE FUNCTION public.rv_clerk_enroll_186(p_plan text,p_name text,p_admin_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; status jsonb; b uuid; subject text; a text:=btrim(coalesce(p_admin_name,''));
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
 status:=public.rv_clerk_membership_status_186();
 IF status->>'state'='active' THEN RETURN status; END IF;
 IF status->>'state'<>'new' OR p_plan IS NULL OR p_plan NOT IN ('agent','brokerage') THEN
   RAISE EXCEPTION 'Membership not eligible' USING ERRCODE='42501';
 END IF;
 IF char_length(a) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Enter your full name'; END IF;
 subject:=status->>'subject';
 IF p_plan='brokerage' THEN
  -- Existing function checks eligibility again, locks identity and creates only a new brokerage.
  b:=public.rv_register_brokerage_091(p_name,a,u.email);
 ELSE
  INSERT INTO public.agent_workspace_profiles(user_id,full_name) VALUES(u.id,a)
  ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name;
 END IF;
 INSERT INTO rv_clerk_membership_private.enrollments(user_id,clerk_subject,plan,brokerage_id)
 VALUES(u.id,subject,p_plan,b);
 RETURN public.rv_clerk_membership_status_186();
END $$;
REVOKE ALL ON FUNCTION public.rv_clerk_enroll_186(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv_clerk_enroll_186(text,text,text) TO authenticated;
COMMIT;
