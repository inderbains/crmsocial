-- CI only. Reopen the disposable 202 fixture window; production is never reset.
UPDATE rv_registration_private.self_service_window SET enabled=true,max_requests=10,closes_at=now()+interval '7 days' WHERE singleton;
UPDATE rv_registration_private.self_service_requests SET last_attempt_at=now()-interval '2 hours';
DO $$ BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.rv205_reserve_registration(text,text,text,boolean,text,text,text,text)','EXECUTE');
 ASSERT NOT has_table_privilege('authenticated','rv_registration_private.trial_requests','SELECT');
END $$;
SET ROLE service_role;
DO $$ DECLARE a jsonb;b jsonb;BEGIN
 BEGIN PERFORM public.rv205_reserve_registration('bad205@example.test','agent','month',true,'Bad','bad','',''); RAISE EXCEPTION 'expected failure'; EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 a:=public.rv205_reserve_registration('trial-agent@example.test','agent','month',true,'Trial Agent','6045551234','','');
 b:=public.rv205_reserve_registration('trial-broker@example.test','brokerage','year',true,'Trial Manager','6045559876','Trial Realty','123 Test Street');
 ASSERT a->>'state'='reserved' AND b->>'state'='reserved';
 PERFORM set_config('rv205.agent',a->>'id',false);
 PERFORM set_config('rv205.broker',b->>'id',false);
 ASSERT public.rv202_finish_registration((a->>'id')::uuid,'sent','mock-agent-205');
 ASSERT public.rv202_finish_registration((b->>'id')::uuid,'sent','mock-broker-205');
END $$;
RESET ROLE;
DO $$ BEGIN ASSERT (SELECT count(*) FROM rv_registration_private.trial_requests WHERE started_at IS NULL)=2; END $$;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('20000000-0000-4000-8000-000000000041','trial-agent@example.test',now()),('20000000-0000-4000-8000-000000000042','trial-broker@example.test',now());
INSERT INTO auth.identities(user_id,provider,provider_id,identity_data)
 SELECT u.id,'custom:clerk-realvolt','user_Trial'||right(u.id::text,2),jsonb_build_object('sub','user_Trial'||right(u.id::text,2),'email_verified',true,'email',u.email)
 FROM auth.users u WHERE right(u.id::text,2) IN ('41','42');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000041',false);
DO $$ DECLARE a jsonb;BEGIN
 a:=public.rv189_registration_status();ASSERT a->>'state'='approved' AND a->'profile'->>'full_name'='Trial Agent' AND a->'trial'->>'interval'='month';
 ASSERT public.rv205_trial_status() IS NULL;
 a:=public.rv189_enroll('agent','','Trial Agent');ASSERT a->>'state'='active';
 a:=public.rv205_trial_status();ASSERT a->>'state'='trialing' AND public.rv189_workspace_access();
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000042',false);
DO $$ DECLARE a jsonb;BEGIN
 a:=public.rv189_registration_status();ASSERT a->'profile'->>'brokerage_name'='Trial Realty' AND a->'trial'->>'interval'='year';
 a:=public.rv189_enroll('brokerage','Trial Realty','Trial Manager');ASSERT a->>'state'='active' AND public.rv189_workspace_access();
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM rv_registration_private.trial_requests WHERE ends_at=((started_at AT TIME ZONE 'UTC')+interval '1 month') AT TIME ZONE 'UTC')=2;
 ASSERT EXISTS(SELECT 1 FROM public.brokerages WHERE name='Trial Realty' AND address='123 Test Street');
END $$;
UPDATE rv_registration_private.trial_requests SET started_at=now()-interval '2 months',ends_at=now()-interval '1 month' WHERE user_id='20000000-0000-4000-8000-000000000041';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000041',false);
DO $$ BEGIN ASSERT public.rv205_trial_status()->>'state'='expired' AND NOT public.rv189_workspace_access(); END $$;
-- The already active 202 member does not acquire a new expiry.
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000031',false);
DO $$ BEGIN ASSERT public.rv205_trial_status() IS NULL AND public.rv189_workspace_access(); END $$;
RESET ROLE;
INSERT INTO rv_platform_private.complimentary_access(user_id,expires_on) VALUES('20000000-0000-4000-8000-000000000041',current_date+10);
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000041',false);
DO $$ BEGIN ASSERT public.rv205_trial_status()->>'state'='extended' AND public.rv189_workspace_access(); END $$;
RESET ROLE;
