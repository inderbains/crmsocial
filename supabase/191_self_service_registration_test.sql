-- 16B: explicitly enabled, limited, NO-CHARGE membership test.
-- Requires 189 and 190. Does not enable public paid admission or change existing accounts.
BEGIN;
CREATE TABLE IF NOT EXISTS rv_registration_private.pilot_settings(
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 closes_at timestamptz,
 remaining integer NOT NULL DEFAULT 0 CHECK(remaining BETWEEN 0 AND 10)
);
INSERT INTO rv_registration_private.pilot_settings(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS rv_registration_private.pilot_enrollments(
 user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
 plan text NOT NULL CHECK(plan IN('agent','brokerage')),
 preferred_interval text NOT NULL CHECK(preferred_interval IN('month','year')),
 offer_cents integer NOT NULL CHECK(offer_cents>=50),
 trial_days integer NOT NULL CHECK(trial_days BETWEEN 0 AND 90),
 brokerage_id uuid REFERENCES public.brokerages(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((plan='brokerage')=(brokerage_id IS NOT NULL))
);
ALTER TABLE rv_registration_private.pilot_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_registration_private.pilot_enrollments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_registration_private.pilot_settings,rv_registration_private.pilot_enrollments FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rv191_pilot_open() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM rv_registration_private.pilot_settings WHERE singleton AND enabled AND closes_at>now() AND remaining>0)
$$;
CREATE OR REPLACE FUNCTION public.rv191_pilot_admin() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 RETURN (SELECT jsonb_build_object('enabled',public.rv191_pilot_open(),'closes_at',closes_at,'remaining',remaining,
 'enrolled',(SELECT count(*) FROM rv_registration_private.pilot_enrollments))
 FROM rv_registration_private.pilot_settings WHERE singleton);
END $$;
CREATE OR REPLACE FUNCTION public.rv191_set_pilot(p_enabled boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'Invalid test setting'; END IF;
 PERFORM 1 FROM rv_registration_private.pilot_settings WHERE singleton FOR UPDATE;
 IF p_enabled AND NOT public.rv191_pilot_open() THEN
  UPDATE rv_registration_private.pilot_settings SET enabled=true,closes_at=now()+interval '7 days',remaining=10 WHERE singleton;
 ELSIF NOT p_enabled THEN
  UPDATE rv_registration_private.pilot_settings SET enabled=false,remaining=0 WHERE singleton;
 END IF;
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(auth.uid(),CASE WHEN p_enabled THEN 'Opened no-charge registration test' ELSE 'Closed no-charge registration test' END);
 RETURN public.rv191_pilot_admin();
END $$;

-- A revoked/expired prior approval, existing legacy identity or reserved invitation must never
-- be silently converted to a different account. Every pilot caller has a verified Clerk identity.
CREATE OR REPLACE FUNCTION public.rv191_pilot_status() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; s jsonb;
BEGIN
 s:=public.rv189_registration_status();
 IF s->>'state' IS DISTINCT FROM 'approval_required' THEN RETURN s; END IF;
 SELECT * INTO u FROM auth.users WHERE id=auth.uid();
 IF NOT FOUND OR NOT public.rv191_pilot_open()
 OR EXISTS(SELECT 1 FROM rv_registration_private.legacy_access WHERE user_id=u.id)
 OR EXISTS(SELECT 1 FROM rv_registration_private.approvals WHERE email=lower(u.email)) THEN
  RETURN jsonb_build_object('state','pilot_unavailable','subject',s->>'subject');
 END IF;
 RETURN jsonb_build_object('state','pilot','subject',s->>'subject','email',lower(u.email),'offers',public.rv190_public_offers());
END $$;
CREATE OR REPLACE FUNCTION public.rv191_pilot_enroll(p_plan text,p_interval text,p_name text,p_admin_name text,p_acknowledged boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; s jsonb; r jsonb; selected jsonb; b uuid; cents integer;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
 -- Lock the global window to atomically enforce the cap.
 PERFORM 1 FROM rv_registration_private.pilot_settings WHERE singleton FOR UPDATE;
 s:=public.rv191_pilot_status();
 IF s->>'state' IS DISTINCT FROM 'pilot' OR p_acknowledged IS DISTINCT FROM true OR p_plan IS NULL OR p_plan NOT IN ('agent','brokerage')
 OR p_interval IS NULL OR p_interval NOT IN ('month','year') THEN RAISE EXCEPTION 'No-charge test registration is unavailable' USING ERRCODE='42501'; END IF;
 SELECT offer INTO selected FROM jsonb_array_elements(s->'offers') AS q(offer) WHERE offer->>'code'=p_plan;
 IF NOT FOUND THEN RAISE EXCEPTION 'Selected plan unavailable'; END IF;
 cents:=(selected->>CASE WHEN p_interval='year' THEN 'annual_cents' ELSE 'monthly_cents' END)::integer;
 -- Existing secure, revoked-for-direct-client enrollment routine, not a new role bypass.
 r:=public.rv_clerk_enroll_186(p_plan,p_name,p_admin_name);
 IF r->>'state' IS DISTINCT FROM 'active' OR r->>'subject' IS DISTINCT FROM s->>'subject' OR r->>'plan' IS DISTINCT FROM p_plan THEN RAISE EXCEPTION 'Membership verification failed'; END IF;
 IF p_plan='brokerage' THEN
  b:=(r->>'brokerage_id')::uuid;
  IF NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=u.id AND brokerage_id=b AND role='admin') THEN RAISE EXCEPTION 'Brokerage membership mismatch'; END IF;
  INSERT INTO rv_platform_private.plan_assignments(brokerage_id,plan_code) VALUES(b,p_plan);
 ELSE
  IF EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=u.id) THEN RAISE EXCEPTION 'Independent membership mismatch'; END IF;
  INSERT INTO rv_platform_private.plan_assignments(user_id,plan_code) VALUES(u.id,p_plan);
 END IF;
 INSERT INTO rv_registration_private.pilot_enrollments(user_id,plan,preferred_interval,offer_cents,trial_days,brokerage_id)
 VALUES(u.id,p_plan,p_interval,cents,(selected->>'trial_days')::integer,b);
 UPDATE rv_registration_private.pilot_settings SET remaining=remaining-1 WHERE singleton;
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(u.id,'Activated no-charge test membership: '||p_plan);
 RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.rv191_pilot_open(),public.rv191_pilot_admin(),public.rv191_set_pilot(boolean),public.rv191_pilot_status(),public.rv191_pilot_enroll(text,text,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv191_pilot_open() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv191_pilot_admin(),public.rv191_set_pilot(boolean),public.rv191_pilot_status(),public.rv191_pilot_enroll(text,text,text,text,boolean) TO authenticated;
COMMIT;
