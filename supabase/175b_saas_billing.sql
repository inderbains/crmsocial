BEGIN;
CREATE TABLE IF NOT EXISTS rv_platform_private.saas_test_events (
 event_id text PRIMARY KEY, event_type text NOT NULL, object_id text NOT NULL, received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE rv_platform_private.saas_test_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_platform_private.saas_test_events FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.rv175b_quote(p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; b uuid; p rv_platform_private.plans; n bigint; free_n bigint; today date := (now() AT TIME ZONE 'America/Vancouver')::date;
BEGIN
 c:=public.rv_platform_management_context(p_user);
 IF (c->>'owner')::boolean THEN RAISE EXCEPTION 'Owner protected'; END IF;
 b:=(c->>'brokerage_id')::uuid;
 SELECT * INTO p FROM rv_platform_private.plans WHERE code=coalesce(c->>'plan_code',CASE WHEN b IS NULL THEN 'agent' ELSE 'brokerage' END) AND enabled AND kind=CASE WHEN b IS NULL THEN 'independent' ELSE 'brokerage' END;
 IF NOT FOUND THEN RAISE EXCEPTION 'No enabled matching plan'; END IF;
 IF b IS NULL THEN
 n:=1;
 SELECT count(*) INTO free_n FROM rv_platform_private.complimentary_access WHERE user_id=p_user AND (expires_on IS NULL OR expires_on>today);
 ELSE
 SELECT count(DISTINCT user_id) INTO n FROM public.brokerage_members WHERE brokerage_id=b;
 IF EXISTS(SELECT 1 FROM rv_platform_private.complimentary_access WHERE brokerage_id=b AND (expires_on IS NULL OR expires_on>today)) THEN free_n:=n;
 ELSE SELECT count(DISTINCT m.user_id) INTO free_n FROM public.brokerage_members m JOIN rv_platform_private.complimentary_access a ON a.user_id=m.user_id WHERE m.brokerage_id=b AND (a.expires_on IS NULL OR a.expires_on>today); END IF;
 END IF;
 RETURN jsonb_build_object('kind',p.kind,'plan',p.code,'unit_cents',p.monthly_cents,'members',n,'free_members',free_n,'estimated_cents',(n-free_n)*p.monthly_cents,'banned',(c->>'banned')::boolean,'checkout_allowed',b IS NULL AND free_n=0 AND p.monthly_cents>0 AND NOT (c->>'banned')::boolean);
END $$;
CREATE OR REPLACE FUNCTION public.rv175b_record_test_event(p_event text,p_type text,p_object text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO rv_platform_private.saas_test_events(event_id,event_type,object_id) VALUES(p_event,p_type,p_object) ON CONFLICT(event_id) DO NOTHING;
END $$;
REVOKE ALL ON FUNCTION public.rv175b_quote(uuid),public.rv175b_record_test_event(text,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv175b_quote(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rv175b_record_test_event(text,text,text) TO service_role;
COMMIT;
