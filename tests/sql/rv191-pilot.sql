-- Run against the isolated 187–190 fixture. No live customer data.
UPDATE rv_platform_private.plans SET enabled=true WHERE code='agent';
DO $$ BEGIN
 ASSERT NOT public.rv191_pilot_open();
 ASSERT NOT has_function_privilege('anon','public.rv191_pilot_enroll(text,text,text,text,boolean)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.rv191_set_pilot(boolean)','EXECUTE');
 ASSERT NOT has_table_privilege('authenticated','rv_registration_private.pilot_enrollments','INSERT');
 ASSERT NOT has_function_privilege('authenticated','public.rv_clerk_enroll_186(text,text,text)','EXECUTE');
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000013',false);
SELECT set_config('rv189.otp','verified',false);
DO $$ BEGIN
 BEGIN PERFORM public.rv191_set_pilot(true);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 ASSERT public.rv191_pilot_status()->>'state'='pilot_unavailable';
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000009',false);
DO $$ BEGIN
 ASSERT (public.rv191_set_pilot(true)->>'enabled')::boolean;
 ASSERT (public.rv191_pilot_admin()->>'remaining')::integer=10;
END $$;
RESET ROLE;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('20000000-0000-4000-8000-000000000021','pilot-agent@example.test',now()),
 ('20000000-0000-4000-8000-000000000022','pilot-broker@example.test',now()),
 ('20000000-0000-4000-8000-000000000023','pilot-no-clerk@example.test',now()),
 ('20000000-0000-4000-8000-000000000024','pilot-expired@example.test',now());
INSERT INTO auth.identities(user_id,provider,provider_id,identity_data)
 SELECT u.id,'custom:clerk-realvolt','user_Pilot'||right(u.id::text,2),jsonb_build_object('sub','user_Pilot'||right(u.id::text,2),'email_verified',true,'email',u.email)
 FROM auth.users u WHERE right(u.id::text,2) IN ('21','22','24');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000014',false);
DO $$ BEGIN ASSERT public.rv191_pilot_status()->>'state'='pilot_unavailable'; END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000023',false);
DO $$ BEGIN BEGIN PERFORM public.rv191_pilot_enroll('agent','month','','No Clerk',true);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000021',false);
DO $$ DECLARE r jsonb;BEGIN
 ASSERT public.rv191_pilot_status()->>'state'='pilot';
 ASSERT NOT public.rv189_workspace_access();
 BEGIN PERFORM public.rv191_pilot_enroll('agent','year','','Pilot Agent',false);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 r:=public.rv191_pilot_enroll('agent','year','','Pilot Agent',true);
 ASSERT r->>'state'='active' AND r->>'plan'='agent';
 ASSERT public.rv189_workspace_access();
 BEGIN PERFORM public.rv191_pilot_enroll('brokerage','month','Wrong','Pilot Agent',true);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000022',false);
DO $$ DECLARE r jsonb;BEGIN
 r:=public.rv191_pilot_enroll('brokerage','month','Pilot Realty','Pilot Broker',true);
 ASSERT r->>'state'='active' AND r->>'plan'='brokerage';
 ASSERT public.rv189_workspace_access();
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT remaining FROM rv_registration_private.pilot_settings WHERE singleton)=8;
 ASSERT (SELECT count(*) FROM rv_registration_private.pilot_enrollments)=2;
 ASSERT (SELECT preferred_interval FROM rv_registration_private.pilot_enrollments WHERE user_id='20000000-0000-4000-8000-000000000021')='year';
 ASSERT (SELECT offer_cents FROM rv_registration_private.pilot_enrollments WHERE user_id='20000000-0000-4000-8000-000000000022')=6999;
 ASSERT NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id='20000000-0000-4000-8000-000000000021');
 ASSERT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id='20000000-0000-4000-8000-000000000022' AND role='admin');
END $$;
UPDATE rv_registration_private.pilot_settings SET remaining=0 WHERE singleton;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000024',false);
DO $$ BEGIN
 ASSERT NOT public.rv191_pilot_open();
 ASSERT public.rv191_pilot_status()->>'state'='pilot_unavailable';
 BEGIN PERFORM public.rv191_pilot_enroll('agent','month','','Expired Pilot',true);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000021',false);
DO $$ BEGIN ASSERT public.rv189_workspace_access(); END $$;
RESET ROLE;
