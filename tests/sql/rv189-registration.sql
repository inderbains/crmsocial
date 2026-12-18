-- Run after the actual 187/188 agreement/invitation tests and real 091/093,189.
DO $$ BEGIN
 ASSERT NOT has_schema_privilege('authenticated','rv_registration_private','USAGE');
 ASSERT NOT has_function_privilege('authenticated','public.rv_clerk_enroll_186(text,text,text)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.rv_register_brokerage_091(text,text,text)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.rv189_finish_registration_invite(uuid,text,text)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.rv189_enroll(text,text,text)','EXECUTE');
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
SELECT set_config('rv189.otp','verified',false);
DO $$ BEGIN
 BEGIN PERFORM public.rv189_approve_registration('fake@example.test','brokerage');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.rv189_registration_list();RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000009',false);
SELECT set_config('rv189.otp','unverified',false);
DO $$ BEGIN
 BEGIN PERFORM public.rv189_approve_registration('fake@example.test','brokerage');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('rv189.otp','verified',false);
DO $$ DECLARE i uuid;b uuid;b2 uuid; revoked uuid; result jsonb; BEGIN
 BEGIN PERFORM public.rv189_approve_registration('agent-a@example.test','brokerage');RAISE EXCEPTION 'expected existing account denial';EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Existing account%';END;
 i:=public.rv189_approve_registration('NEW-AGENT@example.test','agent');
 b:=public.rv189_approve_registration('new-broker@example.test','brokerage');
 b2:=public.rv189_approve_registration('new-broker2@example.test','brokerage');
 revoked:=public.rv189_approve_registration('revoked@example.test','agent');
 ASSERT public.rv189_revoke_registration(revoked);
 BEGIN PERFORM public.rv189_approve_registration('new-agent@example.test','brokerage');RAISE EXCEPTION 'expected duplicate denial';EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Registration already%';END;
 result:=public.rv189_claim_registration_invite(b);
 ASSERT result->>'email'='new-broker@example.test' AND result->>'plan'='brokerage';
 BEGIN PERFORM public.rv189_claim_registration_invite(b);RAISE EXCEPTION 'expected duplicate claim';EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Approval unavailable%';END;
 PERFORM set_config('rv189.brokerinvite',b::text,false);
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ BEGIN ASSERT public.rv189_finish_registration_invite(current_setting('rv189.brokerinvite')::uuid,'sent','test-provider');END $$;
RESET ROLE;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('20000000-0000-4000-8000-000000000010','new-agent@example.test',now()),
 ('20000000-0000-4000-8000-000000000011','new-broker@example.test',now()),
 ('20000000-0000-4000-8000-000000000012','new-broker2@example.test',now()),
 ('20000000-0000-4000-8000-000000000013','unapproved@example.test',now()),
 ('20000000-0000-4000-8000-000000000014','revoked@example.test',now());
INSERT INTO auth.identities(user_id,provider,provider_id,identity_data)
 SELECT u.id,'custom:clerk-realvolt','user_Reg'||right(u.id::text,2),jsonb_build_object('sub','user_Reg'||right(u.id::text,2),'email_verified',true,'email',u.email)
 FROM auth.users u WHERE right(u.id::text,2) IN ('10','11','12','13','14');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000013',false);
DO $$ BEGIN
 ASSERT public.rv189_registration_status()->>'state'='approval_required'; ASSERT NOT public.rv189_workspace_access();
 BEGIN PERFORM public.rv189_enroll('brokerage','Wrong','Unapproved');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000014',false);
DO $$ BEGIN
 ASSERT public.rv189_registration_status()->>'state'='approval_required';
 BEGIN PERFORM public.rv189_enroll('agent','','Revoked');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000010',false);
DO $$ DECLARE s jsonb; BEGIN
 s:=public.rv189_registration_status();ASSERT s->>'plan'='agent' AND s->>'state'='approved'; ASSERT NOT public.rv189_workspace_access();
 BEGIN PERFORM public.rv189_enroll('brokerage','Wrong','Agent');RAISE EXCEPTION 'expected plan denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 s:=public.rv189_enroll('agent','','Independent Agent');ASSERT s->>'state'='active' AND s->>'plan'='agent'; ASSERT public.rv189_workspace_access();
 ASSERT public.rv189_enroll('brokerage','Ignored','Agent')->>'plan'='agent';
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000011',false);
DO $$ DECLARE s jsonb;BEGIN
 ASSERT public.rv189_registration_status()->>'plan'='brokerage';
 BEGIN PERFORM public.rv189_enroll('agent','','Wrong');RAISE EXCEPTION 'expected plan denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 s:=public.rv189_enroll('brokerage','New Brokerage A','Broker A');ASSERT s->>'plan'='brokerage' AND s->>'state'='active'; ASSERT public.rv189_workspace_access();
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000012',false);
DO $$ BEGIN ASSERT public.rv189_enroll('brokerage','New Brokerage B','Broker B')->>'state'='active';END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
DO $$ BEGIN ASSERT public.rv189_registration_status()->>'plan'='invited'; ASSERT public.rv189_workspace_access(); END $$;
RESET ROLE;
DO $$ DECLARE b1 uuid;b2 uuid;BEGIN
 SELECT brokerage_id INTO b1 FROM public.brokerage_members WHERE user_id='20000000-0000-4000-8000-000000000011' AND role='admin';
 SELECT brokerage_id INTO b2 FROM public.brokerage_members WHERE user_id='20000000-0000-4000-8000-000000000012' AND role='admin';
 ASSERT b1 IS NOT NULL AND b2 IS NOT NULL AND b1<>b2;
 ASSERT (SELECT name FROM public.brokerages WHERE id=b1)='New Brokerage A';
 ASSERT (SELECT name FROM public.brokerages WHERE id=b2)='New Brokerage B';
 ASSERT NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id IN ('20000000-0000-4000-8000-000000000010','20000000-0000-4000-8000-000000000013','20000000-0000-4000-8000-000000000014'));
 ASSERT (SELECT full_name FROM public.agent_workspace_profiles WHERE user_id='20000000-0000-4000-8000-000000000010')='Independent Agent';
 ASSERT NOT EXISTS(SELECT 1 FROM public.agent_workspace_profiles WHERE user_id IN ('20000000-0000-4000-8000-000000000013','20000000-0000-4000-8000-000000000014'));
 ASSERT (SELECT count(*) FROM rv_registration_private.approvals WHERE status='consumed')=3;
 ASSERT (SELECT count(*) FROM rv_platform_private.plan_assignments)=3;
 ASSERT (SELECT count(*) FROM rv_registration_private.approvals WHERE status='revoked')=1;
 ASSERT (SELECT count(*) FROM rv_onboarding_private.welcome)=2;
END $$;
