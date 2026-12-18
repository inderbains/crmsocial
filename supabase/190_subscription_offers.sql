-- Phase 16A: configurable new-customer offers and owner-only Stripe test quotes.
-- Requires 088, 175B and 189. No new public auth or workspace admission.
BEGIN;
CREATE TABLE IF NOT EXISTS rv_platform_private.subscription_offers (
 plan_code text PRIMARY KEY REFERENCES rv_platform_private.plans(code) ON DELETE CASCADE CHECK(plan_code IN ('agent','brokerage')),
 annual_free_months integer NOT NULL DEFAULT 2 CHECK(annual_free_months BETWEEN 0 AND 6),
 trial_days integer NOT NULL DEFAULT 0 CHECK(trial_days BETWEEN 0 AND 90),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE rv_platform_private.subscription_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_platform_private.subscription_offers FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO rv_platform_private.subscription_offers(plan_code)
SELECT code FROM rv_platform_private.plans WHERE code IN ('agent','brokerage')
ON CONFLICT(plan_code) DO NOTHING;

-- Only marketed, enabled plans and non-sensitive offer fields are public.
CREATE OR REPLACE FUNCTION public.rv190_public_offers() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('code',p.code,'name',p.name,'monthly_cents',p.monthly_cents,
 'annual_cents',p.monthly_cents*(12-o.annual_free_months),'annual_free_months',o.annual_free_months,
 'trial_days',o.trial_days) ORDER BY p.code),'[]'::jsonb)
 FROM rv_platform_private.plans p JOIN rv_platform_private.subscription_offers o ON o.plan_code=p.code
 WHERE p.enabled AND p.monthly_cents>=50 AND ((p.code='agent' AND p.kind='independent') OR (p.code='brokerage' AND p.kind='brokerage'))
$$;
CREATE OR REPLACE FUNCTION public.rv190_admin_offers() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('code',p.code,'name',p.name,'monthly_cents',p.monthly_cents,
 'annual_cents',p.monthly_cents*(12-o.annual_free_months),'annual_free_months',o.annual_free_months,
 'trial_days',o.trial_days,'enabled',p.enabled) ORDER BY p.code)
 FROM rv_platform_private.plans p JOIN rv_platform_private.subscription_offers o ON o.plan_code=p.code),'[]'::jsonb);
END $$;
CREATE OR REPLACE FUNCTION public.rv190_save_offer(p_code text,p_monthly_cents integer,p_annual_free_months integer,p_trial_days integer) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 IF p_code IS NULL OR p_code NOT IN ('agent','brokerage') OR p_monthly_cents IS NULL OR p_monthly_cents NOT BETWEEN 50 AND 10000000
 OR p_annual_free_months IS NULL OR p_annual_free_months NOT BETWEEN 0 AND 6
 OR p_trial_days IS NULL OR p_trial_days NOT BETWEEN 0 AND 90 THEN RAISE EXCEPTION 'Invalid offer settings'; END IF;
 UPDATE rv_platform_private.plans SET monthly_cents=p_monthly_cents,updated_at=now() WHERE code=p_code;
 IF NOT FOUND THEN RAISE EXCEPTION 'Plan unavailable'; END IF;
 INSERT INTO rv_platform_private.subscription_offers(plan_code,annual_free_months,trial_days) VALUES(p_code,p_annual_free_months,p_trial_days)
 ON CONFLICT(plan_code) DO UPDATE SET annual_free_months=excluded.annual_free_months,trial_days=excluded.trial_days,updated_at=now();
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(auth.uid(),'Saved subscription offer: '||p_code);
 RETURN true;
END $$;
-- Owner-only test checkout, using the existing eligibility and complimentary checks.
CREATE OR REPLACE FUNCTION public.rv190_test_quote(p_user uuid,p_interval text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE q jsonb; offer rv_platform_private.subscription_offers; months integer; trial integer; cents integer;
BEGIN
 IF p_interval IS NULL OR p_interval NOT IN ('month','year') THEN RAISE EXCEPTION 'Invalid billing interval'; END IF;
 q:=public.rv175b_quote(p_user);
 SELECT * INTO offer FROM rv_platform_private.subscription_offers WHERE plan_code=q->>'plan';
 months:=CASE WHEN p_interval='year' THEN 12-coalesce(offer.annual_free_months,0) ELSE 1 END;
 trial:=coalesce(offer.trial_days,0);
 cents:=(q->>'unit_cents')::integer*months;
 RETURN q||jsonb_build_object('interval',p_interval,'interval_cents',cents,'trial_days',trial);
END $$;
REVOKE ALL ON FUNCTION public.rv190_public_offers(),public.rv190_admin_offers(),public.rv190_save_offer(text,integer,integer,integer),public.rv190_test_quote(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv190_public_offers() TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv190_admin_offers(),public.rv190_save_offer(text,integer,integer,integer),public.rv190_test_quote(uuid,text) TO authenticated;
COMMIT;
