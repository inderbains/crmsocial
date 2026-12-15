-- Update 186: staged Clerk membership enrollment using native Supabase OAuth sessions.
-- Apply in a test database first. No existing roles, policies, subscriptions or identities are changed.
BEGIN;
CREATE SCHEMA IF NOT EXISTS rv_clerk_membership_private;
REVOKE ALL ON SCHEMA rv_clerk_membership_private FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS rv_clerk_membership_private.enrollments (
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 clerk_subject text NOT NULL UNIQUE,
 plan text NOT NULL CHECK (plan IN ('agent','brokerage','invited')),
 brokerage_id uuid REFERENCES public.brokerages(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((plan='agent' AND brokerage_id IS NULL) OR (plan IN ('brokerage','invited') AND brokerage_id IS NOT NULL))
);
ALTER TABLE rv_clerk_membership_private.enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_clerk_membership_private.enrollments FROM PUBLIC, anon, authenticated;

-- Provider identity is read from auth.identities, never from mutable user_metadata.
-- Fail closed if the configured provider does not persist a verified email claim.
CREATE OR REPLACE FUNCTION public.rv_clerk_membership_status_186()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; subject text; matches integer; e rv_clerk_membership_private.enrollments; invited uuid; terms jsonb;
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
   IF e.plan='invited' AND (NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=u.id AND brokerage_id=e.brokerage_id AND role='agent') OR NOT EXISTS(SELECT 1 FROM public.office_agents WHERE user_id=u.id AND brokerage_id=e.brokerage_id AND status='Active')) THEN
    RAISE EXCEPTION 'Agent membership requires review' USING ERRCODE='42501';
   END IF;
   RETURN jsonb_build_object('state','active','subject',subject,'plan',e.plan,'brokerage_id',e.brokerage_id);
 END IF;
 -- A pending invitation must already be reserved to this exact native user by the existing service.
 IF coalesce(u.raw_app_meta_data->>'rv_invite_profile','') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}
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
-- The Clerk alternative to the legacy password-required invitation wrapper.
-- No change to the legacy RPC: only this function accepts verified Clerk identities.
CREATE OR REPLACE FUNCTION public.rv_clerk_accept_invitation_186(p_profile uuid,p_name text,p_phone text,p_licence text,p_expected jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $
DECLARE u auth.users; p public.office_agents; s jsonb; actual jsonb; n text:=btrim(coalesce(p_name,''));
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
 s:=public.rv_clerk_membership_status_186();
 IF s->>'state'<>'invited' OR s->'terms'->>'id' IS DISTINCT FROM p_profile::text THEN
  RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501';
 END IF;
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile FOR UPDATE;
 IF NOT FOUND OR p.status<>'Invited' OR p.user_id IS NOT NULL OR p.invitation_expires_at IS NULL OR p.invitation_expires_at<now()
 OR p.email IS DISTINCT FROM lower(btrim(u.email)) OR NOT rv_platform_private.invite_identity_ok_092(u.id,p.id) THEN
  RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501';
 END IF;
 actual:=public.rv_invitation_details(p.id);
 IF actual IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Invitation terms changed. Review again before accepting.'; END IF;
 IF char_length(n) NOT BETWEEN 1 AND 150 OR char_length(coalesce(p_phone,''))>100 OR char_length(coalesce(p_licence,''))>100 THEN RAISE EXCEPTION 'Invalid profile details'; END IF;
 INSERT INTO public.brokerage_members(user_id,brokerage_id,role) VALUES(u.id,p.brokerage_id,'agent');
 UPDATE public.office_agents SET user_id=u.id,full_name=n,phone=coalesce(p_phone,''),license_number=coalesce(p_licence,''),status='Active',accepted_at=now() WHERE id=p.id;
 INSERT INTO public.transaction_reviewers(agent_id,admin_id) VALUES(u.id,p.reviewer_id) ON CONFLICT(agent_id) DO UPDATE SET admin_id=excluded.admin_id;
 INSERT INTO public.agent_workspace_profiles(user_id,full_name) VALUES(u.id,n) ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name;
 INSERT INTO rv_clerk_membership_private.enrollments(user_id,clerk_subject,plan,brokerage_id) VALUES(u.id,s->>'subject','invited',p.brokerage_id);
 RETURN public.rv_clerk_membership_status_186();
END $;
REVOKE ALL ON FUNCTION public.rv_clerk_accept_invitation_186(uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv_clerk_accept_invitation_186(uuid,text,text,text,jsonb) TO authenticated;
COMMIT;
 THEN
  invited:=(u.raw_app_meta_data->>'rv_invite_profile')::uuid;
  IF EXISTS(SELECT 1 FROM public.office_agents WHERE id=invited AND status='Invited' AND user_id IS NULL AND invitation_expires_at>=now()) THEN
   terms:=public.rv_invitation_details(invited);
   RETURN jsonb_build_object('state','invited','subject',subject,'terms',terms);
  END IF;
  RETURN jsonb_build_object('state','review','subject',subject);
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
