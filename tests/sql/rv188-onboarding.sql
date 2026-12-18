-- After actual 187 tests have accepted two invitations and one amendment.
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM rv_onboarding_private.welcome)=2;
 ASSERT NOT has_schema_privilege('authenticated','rv_onboarding_private','USAGE');
 ASSERT NOT has_function_privilege('authenticated','public.rv188_claim_welcome(uuid,uuid)','EXECUTE');
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE brand jsonb;w jsonb; BEGIN
 brand:=public.rv188_brand_save('10000000-0000-4000-8000-000000000001','#236734',encode(decode('89504e470d0a1a0a','hex'),'base64'),'image/png');
 ASSERT brand->>'name'='Orange Realty' AND brand->>'color'='#236734';
 w:=public.rv188_welcome_status('30000000-0000-4000-8000-000000000001');
 ASSERT w->>'status'='queued';
 PERFORM set_config('rv188.offer',w->>'id',false);
 BEGIN PERFORM public.rv188_brand_save('10000000-0000-4000-8000-000000000002','#236734','','');RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 BEGIN PERFORM public.rv188_welcome_status('30000000-0000-4000-8000-000000000001');RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ DECLARE j jsonb; oid uuid:=current_setting('rv188.offer')::uuid; lid uuid; BEGIN
 ASSERT public.rv188_claim_welcome(oid,'20000000-0000-4000-8000-000000000002') IS NULL;
 j:=public.rv188_claim_welcome(oid,'20000000-0000-4000-8000-000000000003');
 ASSERT j->>'recipient'='agent-a@example.test';
 ASSERT j->'agreement'->>'document_text' LIKE '%Corrected brokerage wording.%';
 ASSERT j->'agreement'->'acceptance'->>'signer_name'='Agent A';
 ASSERT public.rv188_claim_welcome(oid,'20000000-0000-4000-8000-000000000003') IS NULL;
 BEGIN PERFORM public.rv188_reserve_welcome(oid,'office@unverified.example','20000000-0000-4000-8000-000000000001','Welcome');RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Sender unavailable%'; END;
 lid:=public.rv188_reserve_welcome(oid,'office@orange.example','20000000-0000-4000-8000-000000000001','Welcome');
 ASSERT lid IS NOT NULL;
 ASSERT public.rv188_finish_welcome(oid,'accepted','provider-test');
 ASSERT public.rv188_claim_welcome(oid,'20000000-0000-4000-8000-000000000003') IS NULL;
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE recipient='agent-a@example.test' AND sender='office@orange.example' AND status='accepted')=1;
END $$;
