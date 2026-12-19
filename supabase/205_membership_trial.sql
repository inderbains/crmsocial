-- RV205: one calendar month of free access from verified activation.
-- Install after 202. Existing memberships and invitation/approval records are untouched.
BEGIN;
CREATE TABLE IF NOT EXISTS rv_registration_private.trial_requests(
 approval_id uuid PRIMARY KEY REFERENCES rv_registration_private.self_service_requests(approval_id) ON DELETE CASCADE,
 full_name text NOT NULL CHECK(char_length(full_name) BETWEEN 1 AND 150),
 phone text NOT NULL CHECK(char_length(phone) BETWEEN 7 AND 50),
 brokerage_name text NOT NULL DEFAULT '' CHECK(char_length(brokerage_name)<=100),
 office_address text NOT NULL DEFAULT '' CHECK(char_length(office_address)<=300),
 user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
 brokerage_id uuid UNIQUE REFERENCES public.brokerages(id) ON DELETE CASCADE,
 started_at timestamptz,
 ends_at timestamptz,
 CHECK((user_id IS NULL AND brokerage_id IS NULL AND started_at IS NULL AND ends_at IS NULL) OR
 (user_id IS NOT NULL AND started_at IS NOT NULL AND ends_at IS NOT NULL AND ends_at>started_at))
);
ALTER TABLE rv_registration_private.trial_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_registration_private.trial_requests FROM PUBLIC,anon,authenticated,service_role;
-- Reuse 202's bounded, origin-bound, server-only reservation and email verification.
-- Retrying a failed reservation never changes the original trial request.
CREATE OR REPLACE FUNCTION public.rv205_reserve_registration(p_email text,p_plan text,p_interval text,p_acknowledged boolean,p_full_name text,p_phone text,p_brokerage_name text,p_office_address text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n text:=btrim(coalesce(p_full_name,'')); ph text:=btrim(coalesce(p_phone,'')); b text:=btrim(coalesce(p_brokerage_name,'')); addr text:=btrim(coalesce(p_office_address,''));
 claim jsonb; rid uuid; t rv_registration_private.trial_requests;
BEGIN
 IF char_length(n) NOT BETWEEN 1 AND 150 OR char_length(ph)>50 OR ph !~ '^\+?[0-9(). -]+$'
 OR char_length(regexp_replace(ph,'[^0-9]','','g')) NOT BETWEEN 7 AND 15
 OR char_length(b)>100 OR char_length(addr)>300 OR n ~ '[[:cntrl:]]' OR b ~ '[[:cntrl:]]' OR addr ~ '[[:cntrl:]]'
 OR (p_plan='brokerage' AND b='') OR (p_plan='agent' AND (b<>'' OR addr<>'')) THEN
  RAISE EXCEPTION 'Invalid registration profile' USING ERRCODE='22023';
 END IF;
 claim:=public.rv202_reserve_registration(p_email,p_plan,p_interval,p_acknowledged);
 IF claim->>'state'<>'reserved' THEN RETURN claim; END IF;
 rid:=(claim->>'id')::uuid;
 INSERT INTO rv_registration_private.trial_requests(approval_id,full_name,phone,brokerage_name,office_address)
 VALUES(rid,n,ph,b,addr) ON CONFLICT(approval_id) DO NOTHING;
 SELECT * INTO t FROM rv_registration_private.trial_requests WHERE approval_id=rid;
 RETURN claim||jsonb_build_object('full_name',t.full_name);
END $$;
-- A database trigger covers every existing verified enrollment path, including a direct RPC caller.
CREATE OR REPLACE FUNCTION rv_registration_private.start_trial_205()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e rv_clerk_membership_private.enrollments; t rv_registration_private.trial_requests;
BEGIN
 IF OLD.status='consumed' OR NEW.status<>'consumed' THEN RETURN NEW; END IF;
 SELECT * INTO t FROM rv_registration_private.trial_requests WHERE approval_id=NEW.id FOR UPDATE;
 IF NOT FOUND THEN RETURN NEW; END IF;
 IF t.started_at IS NOT NULL THEN RAISE EXCEPTION 'Trial already activated'; END IF;
 SELECT * INTO e FROM rv_clerk_membership_private.enrollments WHERE user_id=NEW.consumed_by;
 IF NOT FOUND OR e.plan<>NEW.plan OR NEW.consumed_at IS NULL THEN RAISE EXCEPTION 'Trial membership mismatch'; END IF;
 UPDATE rv_registration_private.trial_requests SET user_id=e.user_id,brokerage_id=e.brokerage_id,
 started_at=NEW.consumed_at,ends_at=((NEW.consumed_at AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC' WHERE approval_id=NEW.id;
 -- Only populate an empty address for the newly created verified brokerage.
 IF e.plan='brokerage' AND t.office_address<>'' THEN UPDATE public.brokerages SET address=t.office_address WHERE id=e.brokerage_id AND coalesce(address,'')=''; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rv205_start_trial ON rv_registration_private.approvals;
CREATE TRIGGER rv205_start_trial AFTER UPDATE OF status ON rv_registration_private.approvals FOR EACH ROW EXECUTE FUNCTION rv_registration_private.start_trial_205();
-- Preserve existing approval and verified identity logic; prefill only the approved applicant's own form.
CREATE OR REPLACE FUNCTION public.rv189_registration_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s jsonb; u auth.users; r rv_registration_private.approvals; t rv_registration_private.trial_requests; req rv_registration_private.self_service_requests;
BEGIN
 s:=public.rv_clerk_membership_status_186();
 IF s->>'state'<>'new' THEN RETURN s; END IF;
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 SELECT * INTO r FROM rv_registration_private.approvals WHERE email=lower(u.email) AND status='approved' AND expires_at>now();
 IF NOT FOUND OR NOT rv_registration_private.plan_enabled(r.plan) THEN RETURN jsonb_build_object('state','approval_required','subject',s->>'subject'); END IF;
 s:=jsonb_build_object('state','approved','subject',s->>'subject','plan',r.plan,'email',lower(u.email));
 SELECT * INTO t FROM rv_registration_private.trial_requests WHERE approval_id=r.id;
 IF NOT FOUND THEN RETURN s; END IF;
 SELECT * INTO req FROM rv_registration_private.self_service_requests WHERE approval_id=r.id;
 RETURN s||jsonb_build_object('profile',jsonb_build_object('full_name',t.full_name,'phone',t.phone,'brokerage_name',t.brokerage_name,'office_address',t.office_address),
 'trial',jsonb_build_object('interval',req.preferred_interval,'offer_cents',req.offer_cents));
END $$;
-- A member sees their own or their current brokerage's trial dates, not another applicant's details.
CREATE OR REPLACE FUNCTION public.rv205_trial_status()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; b uuid; t rv_registration_private.trial_requests; extended boolean;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 IF NOT FOUND OR u.email_confirmed_at IS NULL OR coalesce(u.banned_until>now(),false) THEN RETURN NULL; END IF;
 SELECT brokerage_id INTO b FROM public.brokerage_members WHERE user_id=u.id;
 SELECT * INTO t FROM rv_registration_private.trial_requests WHERE started_at IS NOT NULL AND (user_id=u.id OR (b IS NOT NULL AND brokerage_id=b))
 ORDER BY (brokerage_id IS NOT DISTINCT FROM b AND b IS NOT NULL) DESC, started_at DESC LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM rv_platform_private.complimentary_access c WHERE (c.user_id=u.id OR (b IS NOT NULL AND c.brokerage_id=b))
 AND (c.expires_on IS NULL OR c.expires_on>(now() AT TIME ZONE 'America/Vancouver')::date)) INTO extended;
 RETURN jsonb_build_object('state',CASE WHEN t.ends_at>now() THEN 'trialing' WHEN extended THEN 'extended' ELSE 'expired' END,'started_at',t.started_at,'ends_at',t.ends_at);
END $$;
-- Existing accounts and approved legacy pilot memberships remain governed by their prior rules.
-- This only extends the existing application admission check, not table RLS or provider access.
CREATE OR REPLACE FUNCTION public.rv189_workspace_access()
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; st jsonb;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 IF NOT FOUND OR u.email_confirmed_at IS NULL OR coalesce(u.banned_until>now(),false) THEN RETURN false; END IF;
 IF public.rv205_trial_status()->>'state'='expired' THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM rv_clerk_membership_private.enrollments WHERE user_id=u.id) THEN
  BEGIN st:=public.rv_clerk_membership_status_186();RETURN coalesce(st->>'state'='active',false);
  EXCEPTION WHEN insufficient_privilege THEN RETURN false;END;
 END IF;
 IF EXISTS(SELECT 1 FROM rv_registration_private.legacy_access WHERE user_id=u.id) THEN RETURN true; END IF;
 RETURN EXISTS(SELECT 1 FROM public.office_agents a JOIN public.brokerage_members m ON m.user_id=a.user_id AND m.brokerage_id=a.brokerage_id
 WHERE a.user_id=u.id AND a.status='Active' AND a.email=lower(u.email) AND m.role='agent');
END $$;
REVOKE ALL ON FUNCTION rv_registration_private.start_trial_205(),public.rv205_reserve_registration(text,text,text,boolean,text,text,text,text),public.rv205_trial_status(),public.rv189_registration_status(),public.rv189_workspace_access() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv205_reserve_registration(text,text,text,boolean,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rv205_trial_status(),public.rv189_registration_status(),public.rv189_workspace_access() TO authenticated;
COMMIT;
