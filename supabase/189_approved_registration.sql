-- 189: platform-owner-approved new Clerk registrations. Apply after 088,091,093,186–188.
-- No public approval; agent invitations and existing memberships keep their original path.
BEGIN;
CREATE SCHEMA IF NOT EXISTS rv_registration_private;
REVOKE ALL ON SCHEMA rv_registration_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE IF NOT EXISTS rv_registration_private.approvals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL CHECK(email=lower(btrim(email)) AND length(email)<=254),
 plan text NOT NULL CHECK(plan IN ('agent','brokerage')),
 status text NOT NULL DEFAULT 'approved' CHECK(status IN ('approved','revoked','consumed')),
 approved_by uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '14 days',
 consumed_by uuid,
 consumed_at timestamptz,
 invitation_status text NOT NULL DEFAULT 'not_sent' CHECK(invitation_status IN ('not_sent','sending','sent','failed','unknown')),
 send_claimed_at timestamptz,
 provider_id text,
 CHECK((status='consumed')=(consumed_by IS NOT NULL AND consumed_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS rv189_one_open_email ON rv_registration_private.approvals(email) WHERE status='approved';
ALTER TABLE rv_registration_private.approvals ENABLE ROW LEVEL SECURITY;
-- Preserve existing native users without granting newly-created, unapproved identities a workspace.
CREATE TABLE IF NOT EXISTS rv_registration_private.legacy_access(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE);
ALTER TABLE rv_registration_private.legacy_access ENABLE ROW LEVEL SECURITY;
-- Capture exactly once, not on a migration re-run.
CREATE TABLE IF NOT EXISTS rv_registration_private.rollout(singleton boolean PRIMARY KEY CHECK(singleton),installed_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE rv_registration_private.rollout ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM rv_registration_private.rollout WHERE singleton) THEN
  INSERT INTO rv_registration_private.legacy_access(user_id)
  SELECT u.id FROM auth.users u
  WHERE coalesce(u.raw_app_meta_data->>'rv_invite_profile','')=''
  AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE lower(a.email)=lower(u.email) AND a.status='Invited' AND a.invitation_expires_at>=now())
  ON CONFLICT DO NOTHING;
  INSERT INTO rv_registration_private.rollout(singleton) VALUES(true);
 END IF;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA rv_registration_private FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION rv_registration_private.plan_enabled(p_plan text)
RETURNS boolean LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM rv_platform_private.plans WHERE code=p_plan AND enabled AND
 kind=CASE p_plan WHEN 'agent' THEN 'independent' WHEN 'brokerage' THEN 'brokerage' END)
$$;
CREATE OR REPLACE FUNCTION public.rv189_registration_list()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.approved_at DESC) FROM
 (SELECT id,email,plan,status,approved_at,expires_at,invitation_status,consumed_at FROM rv_registration_private.approvals ORDER BY approved_at DESC LIMIT 200) x),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.rv189_approve_registration(p_email text,p_plan text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text:=lower(btrim(coalesce(p_email,''))); result uuid;
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 IF length(address)>254 OR address !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$' OR p_plan NOT IN ('agent','brokerage') OR NOT rv_registration_private.plan_enabled(p_plan) THEN RAISE EXCEPTION 'Enter a valid email and an enabled membership plan'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(address,189));
 -- New registrations only. Existing, reserved or legacy native identities need review, not a second role.
 IF EXISTS(SELECT 1 FROM auth.users WHERE lower(email)=address) OR EXISTS(SELECT 1 FROM public.office_agents WHERE lower(email)=address AND status='Invited' AND invitation_expires_at>=now()) THEN
  RAISE EXCEPTION 'Existing account or pending brokerage invitation. Use account recovery or the original brokerage invitation.';
 END IF;
 UPDATE rv_registration_private.approvals SET status='revoked' WHERE email=address AND status='approved' AND expires_at<=now();
 IF EXISTS(SELECT 1 FROM rv_registration_private.approvals WHERE email=address AND status IN ('approved','consumed')) THEN RAISE EXCEPTION 'Registration already approved or used'; END IF;
 INSERT INTO rv_registration_private.approvals(email,plan,approved_by) VALUES(address,p_plan,auth.uid()) RETURNING id INTO result;
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(auth.uid(),'Approved new registration: '||result::text);
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.rv189_revoke_registration(p_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 UPDATE rv_registration_private.approvals SET status='revoked' WHERE id=p_id AND status='approved';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(auth.uid(),'Revoked registration approval: '||p_id::text);
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.rv189_claim_registration_invite(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r rv_registration_private.approvals;
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(189,1);
 IF (SELECT count(*) FROM rv_registration_private.approvals WHERE send_claimed_at>now()-interval '1 hour')>=20 THEN RAISE EXCEPTION 'Invitation rate limit reached'; END IF;
 UPDATE rv_registration_private.approvals SET invitation_status='sending',send_claimed_at=now()
 WHERE id=p_id AND status='approved' AND expires_at>now() AND invitation_status='not_sent'
 AND rv_registration_private.plan_enabled(plan)
 AND NOT EXISTS(SELECT 1 FROM auth.users u WHERE lower(u.email)=approvals.email)
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE lower(a.email)=approvals.email AND a.status='Invited' AND a.invitation_expires_at>=now())
 RETURNING * INTO r;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approval unavailable or already attempted'; END IF;
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(auth.uid(),'Reserved registration invitation: '||r.id::text);
 RETURN jsonb_build_object('id',r.id,'email',r.email,'plan',r.plan);
END $$;
CREATE OR REPLACE FUNCTION public.rv189_finish_registration_invite(p_id uuid,p_status text,p_provider text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF p_status NOT IN ('sent','failed','unknown') OR (p_status='sent' AND nullif(p_provider,'') IS NULL) THEN RETURN false; END IF;
 UPDATE rv_registration_private.approvals SET invitation_status=p_status,provider_id=p_provider
 WHERE id=p_id AND invitation_status='sending';
 RETURN FOUND;
END $$;
-- Only the verified native Clerk identity may inspect its own approval. URL parameters are not authority.
CREATE OR REPLACE FUNCTION public.rv189_registration_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s jsonb; u auth.users; r rv_registration_private.approvals;
BEGIN
 s:=public.rv_clerk_membership_status_186();
 IF s->>'state'<>'new' THEN RETURN s; END IF;
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 SELECT * INTO r FROM rv_registration_private.approvals WHERE email=lower(u.email) AND status='approved' AND expires_at>now();
 IF NOT FOUND OR NOT rv_registration_private.plan_enabled(r.plan) THEN RETURN jsonb_build_object('state','approval_required','subject',s->>'subject'); END IF;
 RETURN jsonb_build_object('state','approved','subject',s->>'subject','plan',r.plan,'email',lower(u.email));
END $$;
CREATE OR REPLACE FUNCTION public.rv189_enroll(p_plan text,p_name text,p_admin_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; s jsonb; r rv_registration_private.approvals; result jsonb; b uuid;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
 s:=public.rv_clerk_membership_status_186();
 IF s->>'state'='active' THEN RETURN s; END IF;
 IF s->>'state'<>'new' OR p_plan IS NULL OR p_plan NOT IN ('agent','brokerage') THEN RAISE EXCEPTION 'Registration not eligible' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM rv_registration_private.approvals WHERE email=lower(u.email) AND status='approved' AND expires_at>now() FOR UPDATE;
 IF NOT FOUND OR r.plan<>p_plan OR NOT rv_registration_private.plan_enabled(r.plan) THEN RAISE EXCEPTION 'Approved registration required for this email and plan' USING ERRCODE='42501'; END IF;
 -- Existing 186 and 091 routines remain the trusted atomic workspace creators.
 result:=public.rv_clerk_enroll_186(r.plan,p_name,p_admin_name);
 IF result->>'state'<>'active' OR result->>'subject' IS DISTINCT FROM s->>'subject' OR result->>'plan' IS DISTINCT FROM r.plan THEN RAISE EXCEPTION 'Membership could not be verified'; END IF;
 IF r.plan='brokerage' THEN
  b:=(result->>'brokerage_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE brokerage_id=b AND user_id=u.id AND role='admin') THEN RAISE EXCEPTION 'Brokerage workspace mismatch'; END IF;
  INSERT INTO rv_platform_private.plan_assignments(brokerage_id,plan_code) VALUES(b,r.plan);
 ELSE
  IF EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=u.id) THEN RAISE EXCEPTION 'Independent membership mismatch'; END IF;
  INSERT INTO rv_platform_private.plan_assignments(user_id,plan_code) VALUES(u.id,r.plan);
 END IF;
 UPDATE rv_registration_private.approvals SET status='consumed',consumed_by=u.id,consumed_at=now() WHERE id=r.id;
 RETURN result;
END $$;
-- Application workspace admission; this does not replace existing per-table RLS.
CREATE OR REPLACE FUNCTION public.rv189_workspace_access()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; st jsonb;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 IF NOT FOUND OR u.email_confirmed_at IS NULL OR coalesce(u.banned_until>now(),false) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM rv_clerk_membership_private.enrollments WHERE user_id=u.id) THEN
  BEGIN st:=public.rv_clerk_membership_status_186();RETURN coalesce(st->>'state'='active',false);
  EXCEPTION WHEN insufficient_privilege THEN RETURN false;END;
 END IF;
 -- Existing legacy memberships and the original linked workspace remain available.
 IF EXISTS(SELECT 1 FROM rv_registration_private.legacy_access WHERE user_id=u.id) THEN RETURN true; END IF;
 -- A later legacy brokerage invitation must actually be accepted before workspace access.
 RETURN EXISTS(SELECT 1 FROM public.office_agents a JOIN public.brokerage_members m ON m.user_id=a.user_id AND m.brokerage_id=a.brokerage_id
 WHERE a.user_id=u.id AND a.status='Active' AND a.email=lower(u.email) AND m.role='agent');
END $$;
-- Keep the working invited-agent acceptance RPC and recovery paths unchanged.
-- Old new-membership and legacy brokerage RPCs are internal only; no client bypass.
REVOKE ALL ON FUNCTION public.rv_clerk_enroll_186(text,text,text),public.rv_register_brokerage_091(text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA rv_registration_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.rv189_workspace_access(),public.rv189_registration_list(),public.rv189_approve_registration(text,text),public.rv189_revoke_registration(uuid),public.rv189_claim_registration_invite(uuid),public.rv189_finish_registration_invite(uuid,text,text),public.rv189_registration_status(),public.rv189_enroll(text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv189_workspace_access(),public.rv189_registration_list(),public.rv189_approve_registration(text,text),public.rv189_revoke_registration(uuid),public.rv189_claim_registration_invite(uuid),public.rv189_registration_status(),public.rv189_enroll(text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rv189_finish_registration_invite(uuid,text,text) TO service_role;
COMMIT;
