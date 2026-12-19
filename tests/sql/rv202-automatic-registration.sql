-- CI fixture only, after 186–191. Never execute this test on production.
DO $$ BEGIN
 ASSERT NOT has_function_privilege('anon','public.rv202_reserve_registration(text,text,text,boolean)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.rv202_finish_registration(uuid,text,text)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.rv202_reserve_registration(text,text,text,boolean)','EXECUTE');
 ASSERT NOT has_table_privilege('authenticated','rv_registration_private.self_service_requests','SELECT');
 ASSERT NOT has_function_privilege('authenticated','public.rv_clerk_enroll_186(text,text,text)','EXECUTE');
END $$;
SET ROLE service_role;
DO $$ DECLARE a jsonb;b jsonb;f jsonb;BEGIN
 ASSERT public.rv202_reserve_registration('owner@example.test','agent','month',true)->>'state'='existing';
 BEGIN PERFORM public.rv202_reserve_registration('bad@example.test','agent','month',false);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 a:=public.rv202_reserve_registration('Auto-Agent@example.test','agent','year',true);
 ASSERT a->>'state'='reserved' AND a->>'email'='auto-agent@example.test' AND a->>'interval'='year';
 PERFORM set_config('rv202.agent_id',a->>'id',false);
 ASSERT public.rv202_reserve_registration('auto-agent@example.test','brokerage','month',true)->>'state'='existing';
 b:=public.rv202_reserve_registration('auto-broker@example.test','brokerage','month',true);
 ASSERT b->>'state'='reserved';
 PERFORM set_config('rv202.broker_id',b->>'id',false);
 ASSERT public.rv202_finish_registration((b->>'id')::uuid,'sent','mock-resend-broker');
 ASSERT NOT public.rv202_finish_registration((b->>'id')::uuid,'sent','duplicate');
 f:=public.rv202_reserve_registration('auto-failed@example.test','agent','month',true);
 ASSERT f->>'state'='reserved';
 PERFORM set_config('rv202.failed_id',f->>'id',false);
 ASSERT public.rv202_finish_registration((f->>'id')::uuid,'failed',NULL);
 ASSERT public.rv202_reserve_registration('auto-failed@example.test','agent','month',true)->>'state'='retry_later';
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT status FROM rv_registration_private.approvals WHERE id=current_setting('rv202.agent_id')::uuid)='revoked';
 ASSERT (SELECT status FROM rv_registration_private.approvals WHERE id=current_setting('rv202.broker_id')::uuid)='approved';
 ASSERT (SELECT approved_by IS NULL AND approval_source='self_service' FROM rv_registration_private.approvals WHERE id=current_setting('rv202.broker_id')::uuid);
 ASSERT (SELECT preferred_interval='year' AND offer_cents=29990 FROM rv_registration_private.self_service_requests WHERE approval_id=current_setting('rv202.agent_id')::uuid);
 ASSERT (SELECT preferred_interval='month' AND offer_cents=6999 FROM rv_registration_private.self_service_requests WHERE approval_id=current_setting('rv202.broker_id')::uuid);
END $$;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('20000000-0000-4000-8000-000000000031','auto-agent@example.test',now()),
 ('20000000-0000-4000-8000-000000000032','auto-broker@example.test',now());
INSERT INTO auth.identities(user_id,provider,provider_id,identity_data)
 SELECT u.id,'custom:clerk-realvolt','user_Auto'||right(u.id::text,2),jsonb_build_object('sub','user_Auto'||right(u.id::text,2),'email_verified',true,'email',u.email)
 FROM auth.users u WHERE right(u.id::text,2) IN ('31','32');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000031',false);
DO $$ BEGIN
 ASSERT public.rv189_registration_status()->>'state'='approval_required';
 ASSERT NOT public.rv189_workspace_access();
 BEGIN PERFORM public.rv189_enroll('agent','','Auto Agent');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ BEGIN ASSERT public.rv202_finish_registration(current_setting('rv202.agent_id')::uuid,'sent','mock-resend-agent'); END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000031',false);
DO $$ DECLARE r jsonb;BEGIN
 ASSERT public.rv189_registration_status()->>'state'='approved';
 BEGIN PERFORM public.rv189_enroll('brokerage','Wrong','Auto Agent');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 r:=public.rv189_enroll('agent','','Auto Agent');
 ASSERT r->>'state'='active' AND r->>'plan'='agent';
 ASSERT public.rv189_workspace_access();
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000032',false);
DO $$ DECLARE r jsonb;BEGIN
 r:=public.rv189_enroll('brokerage','Auto Realty','Auto Broker');
 ASSERT r->>'state'='active' AND r->>'plan'='brokerage';
 ASSERT public.rv189_workspace_access();
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id='20000000-0000-4000-8000-000000000031');
 ASSERT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id='20000000-0000-4000-8000-000000000032' AND role='admin');
 ASSERT (SELECT status FROM rv_registration_private.approvals WHERE id=current_setting('rv202.agent_id')::uuid)='consumed';
END $$;
UPDATE rv_registration_private.self_service_requests SET last_attempt_at=now()-interval '2 hours' WHERE approval_id=current_setting('rv202.failed_id')::uuid;
SET ROLE service_role;
DO $$ DECLARE r jsonb;BEGIN
 r:=public.rv202_reserve_registration('auto-failed@example.test','agent','month',true);
 ASSERT r->>'state'='reserved' AND r->>'id'=current_setting('rv202.failed_id');
 ASSERT public.rv202_finish_registration((r->>'id')::uuid,'unknown',NULL);
 ASSERT public.rv202_reserve_registration('auto-failed@example.test','agent','month',true)->>'state'='existing';
END $$;
RESET ROLE;
UPDATE rv_registration_private.self_service_window SET max_requests=3 WHERE singleton;
SET ROLE service_role;
DO $$ BEGIN ASSERT public.rv202_reserve_registration('no-slot@example.test','agent','month',true)->>'state'='closed'; END $$;
RESET ROLE;
UPDATE rv_registration_private.self_service_window SET enabled=false WHERE singleton;
SET ROLE service_role;
DO $$ BEGIN ASSERT public.rv202_reserve_registration('closed@example.test','brokerage','year',true)->>'state'='closed'; END $$;
RESET ROLE;
