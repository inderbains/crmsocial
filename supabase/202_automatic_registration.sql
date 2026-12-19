-- RV202: bounded no-charge self-service registration through verified Clerk invitations.
-- Requires 189 and 190. Install after reviewing in staging; no public Clerk signup or Stripe.
BEGIN;
ALTER TABLE rv_registration_private.approvals ADD COLUMN IF NOT EXISTS approval_source text NOT NULL DEFAULT 'owner';
ALTER TABLE rv_registration_private.approvals ALTER COLUMN approved_by DROP NOT NULL;
ALTER TABLE rv_registration_private.approvals DROP CONSTRAINT IF EXISTS rv202_approval_source;
ALTER TABLE rv_registration_private.approvals ADD CONSTRAINT rv202_approval_source CHECK(
 (approval_source='owner' AND approved_by IS NOT NULL) OR
 (approval_source='self_service' AND approved_by IS NULL));
CREATE TABLE IF NOT EXISTS rv_registration_private.self_service_window (
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT true,
 closes_at timestamptz NOT NULL,
 max_requests integer NOT NULL CHECK(max_requests BETWEEN 1 AND 10)
);
-- One-time window: rerunning this migration must never reopen or reset it.
INSERT INTO rv_registration_private.self_service_window(singleton,closes_at,max_requests)
VALUES(true,now()+interval '7 days',10) ON CONFLICT(singleton) DO NOTHING;
CREATE TABLE IF NOT EXISTS rv_registration_private.self_service_requests(
 approval_id uuid PRIMARY KEY REFERENCES rv_registration_private.approvals(id),
 email text NOT NULL UNIQUE,
 preferred_interval text NOT NULL CHECK(preferred_interval IN ('month','year')),
 offer_cents integer NOT NULL CHECK(offer_cents>=50),
 created_at timestamptz NOT NULL DEFAULT now(),
 last_attempt_at timestamptz NOT NULL DEFAULT now(),
 attempts integer NOT NULL DEFAULT 1 CHECK(attempts BETWEEN 1 AND 2),
 no_charge_acknowledged_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE rv_registration_private.self_service_window ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_registration_private.self_service_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_registration_private.self_service_window,rv_registration_private.self_service_requests FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.rv202_reserve_registration(p_email text,p_plan text,p_interval text,p_acknowledged boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE address text:=lower(btrim(coalesce(p_email,''))); w rv_registration_private.self_service_window;
 r rv_registration_private.self_service_requests; a rv_registration_private.approvals; offer jsonb; cents integer; rid uuid;
BEGIN
 IF p_acknowledged IS DISTINCT FROM true OR length(address)>254 OR address !~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$'
 OR p_plan IS NULL OR p_plan NOT IN('agent','brokerage') OR p_interval IS NULL OR p_interval NOT IN('month','year') THEN
  RAISE EXCEPTION 'Invalid registration' USING ERRCODE='22023';
 END IF;
 -- Serialize the limited test, including invitation retries and the unique-email check.
 SELECT * INTO w FROM rv_registration_private.self_service_window WHERE singleton FOR UPDATE;
 IF NOT FOUND OR NOT w.enabled OR w.closes_at<=now() THEN RETURN jsonb_build_object('state','closed'); END IF;
 IF NOT rv_registration_private.plan_enabled(p_plan) THEN RETURN jsonb_build_object('state','unavailable'); END IF;
 -- Never take over an existing account, reserved brokerage invite, or prior owner approval.
 IF EXISTS(SELECT 1 FROM auth.users u WHERE lower(u.email)=address)
 OR EXISTS(SELECT 1 FROM public.office_agents oa WHERE lower(oa.email)=address AND oa.status='Invited' AND oa.invitation_expires_at>=now())
 OR EXISTS(SELECT 1 FROM rv_registration_private.approvals x WHERE x.email=address AND x.approval_source='owner')
 THEN RETURN jsonb_build_object('state','existing'); END IF;
 SELECT * INTO r FROM rv_registration_private.self_service_requests WHERE email=address;
 IF FOUND THEN
  SELECT * INTO a FROM rv_registration_private.approvals WHERE id=r.approval_id FOR UPDATE;
  IF a.status<>'revoked' OR a.invitation_status<>'failed' OR a.expires_at<=now() OR a.plan<>p_plan OR r.preferred_interval<>p_interval OR r.attempts>=2
  THEN RETURN jsonb_build_object('state','existing'); END IF;
  IF r.last_attempt_at>now()-interval '60 seconds' THEN RETURN jsonb_build_object('state','retry_later'); END IF;
  UPDATE rv_registration_private.self_service_requests SET attempts=attempts+1,last_attempt_at=now() WHERE approval_id=a.id;
  UPDATE rv_registration_private.approvals SET invitation_status='sending',send_claimed_at=now() WHERE id=a.id;
  RETURN jsonb_build_object('state','reserved','id',a.id,'email',address,'plan',a.plan,'interval',r.preferred_interval);
 END IF;
 IF (SELECT count(*) FROM rv_registration_private.self_service_requests)>=w.max_requests THEN RETURN jsonb_build_object('state','closed'); END IF;
 IF (SELECT count(*) FROM rv_registration_private.self_service_requests WHERE last_attempt_at>now()-interval '1 hour')>=5 THEN RETURN jsonb_build_object('state','retry_later'); END IF;
 -- Derive the advertised offer on the server; no amount or payment authorization from the client.
 SELECT x INTO offer FROM jsonb_array_elements(public.rv190_public_offers()) q(x) WHERE x->>'code'=p_plan;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','unavailable'); END IF;
 cents:=(offer->>CASE WHEN p_interval='year' THEN 'annual_cents' ELSE 'monthly_cents' END)::integer;
 -- Not an active registration approval until the matching invitation email is accepted by the provider.
 INSERT INTO rv_registration_private.approvals(email,plan,status,approved_by,approval_source,expires_at,invitation_status,send_claimed_at)
 VALUES(address,p_plan,'revoked',NULL,'self_service',now()+interval '7 days','sending',now()) RETURNING id INTO rid;
 INSERT INTO rv_registration_private.self_service_requests(approval_id,email,preferred_interval,offer_cents) VALUES(rid,address,p_interval,cents);
 RETURN jsonb_build_object('state','reserved','id',rid,'email',address,'plan',p_plan,'interval',p_interval);
END $$;
CREATE OR REPLACE FUNCTION public.rv202_finish_registration(p_id uuid,p_status text,p_provider text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a rv_registration_private.approvals;
BEGIN
 IF p_status IS NULL OR p_status NOT IN ('sent','failed','unknown') OR (p_status='sent' AND nullif(p_provider,'') IS NULL) THEN RETURN false; END IF;
 SELECT * INTO a FROM rv_registration_private.approvals WHERE id=p_id AND approval_source='self_service'
 AND status='revoked' AND invitation_status='sending' FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM rv_registration_private.self_service_requests WHERE approval_id=p_id) THEN RETURN false; END IF;
 IF p_status='sent' THEN
  IF a.expires_at<=now() OR NOT rv_registration_private.plan_enabled(a.plan)
   OR EXISTS(SELECT 1 FROM public.office_agents oa WHERE lower(oa.email)=a.email AND oa.status='Invited' AND oa.invitation_expires_at>=now())
   OR EXISTS(SELECT 1 FROM rv_registration_private.approvals x WHERE x.email=a.email AND x.id<>a.id AND x.status IN ('approved','consumed'))
  THEN
   UPDATE rv_registration_private.approvals SET invitation_status='unknown',provider_id=p_provider WHERE id=p_id;
   RETURN false;
  END IF;
  UPDATE rv_registration_private.approvals SET status='approved',invitation_status='sent',provider_id=p_provider WHERE id=p_id;
 ELSE
  UPDATE rv_registration_private.approvals SET invitation_status=p_status,provider_id=p_provider WHERE id=p_id;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.rv202_reserve_registration(text,text,text,boolean),public.rv202_finish_registration(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv202_reserve_registration(text,text,text,boolean),public.rv202_finish_registration(uuid,text,text) TO service_role;
COMMIT;
