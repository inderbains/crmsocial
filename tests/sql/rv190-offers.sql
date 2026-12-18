DO $$ BEGIN
 ASSERT NOT has_table_privilege('anon','rv_platform_private.subscription_offers','SELECT');
 ASSERT NOT has_function_privilege('anon','public.rv190_save_offer(text,integer,integer,integer)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.rv190_admin_offers()','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.rv190_test_quote(uuid,text)','EXECUTE');
END $$;
SET ROLE anon;
DO $$ DECLARE o jsonb; BEGIN
 o:=public.rv190_public_offers();
 ASSERT jsonb_array_length(o)=2;
 ASSERT o->0->>'code'='agent' AND (o->0->>'annual_cents')::integer=49990;
 ASSERT (o->1->>'annual_cents')::integer=69990;
 ASSERT (o->0->>'trial_days')::integer=0;
END $$;
RESET ROLE;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000010',false);
SELECT set_config('rv189.otp','verified',false);
DO $$ BEGIN
 BEGIN PERFORM public.rv190_save_offer('agent',2999,2,30);RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.rv190_admin_offers();RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 BEGIN PERFORM public.rv190_test_quote('20000000-0000-4000-8000-000000000010','month');RAISE EXCEPTION 'expected denial';EXCEPTION WHEN insufficient_privilege THEN NULL;END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000009',false);
SELECT set_config('rv189.otp','verified',false);
DO $$ DECLARE o jsonb; q jsonb; BEGIN
 ASSERT public.rv190_save_offer('agent',2999,2,30);
 o:=public.rv190_admin_offers();
 ASSERT (o->0->>'monthly_cents')::integer=2999 AND (o->0->>'annual_cents')::integer=29990 AND (o->0->>'trial_days')::integer=30;
 q:=public.rv190_test_quote('20000000-0000-4000-8000-000000000010','year');
 ASSERT (q->>'interval_cents')::integer=29990 AND (q->>'trial_days')::integer=30;
 q:=public.rv190_test_quote('20000000-0000-4000-8000-000000000010','month');
 ASSERT (q->>'interval_cents')::integer=2999;
 BEGIN PERFORM public.rv190_save_offer('agent',2999,2,91);RAISE EXCEPTION 'expected invalid';EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM='Invalid offer settings';END;
END $$;
RESET ROLE;
UPDATE rv_platform_private.plans SET enabled=false WHERE code='agent';
SET ROLE anon;
DO $$ BEGIN ASSERT jsonb_array_length(public.rv190_public_offers())=1; END $$;
RESET ROLE;
