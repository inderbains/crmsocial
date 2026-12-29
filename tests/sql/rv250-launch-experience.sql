-- After rv250-launch-fixture.sql and supabase/250_launch_experience.sql.
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','25000000-0000-4000-8000-000000000001',true);
SELECT set_config('rv250.verified','no',true);
INSERT INTO public.rv250_onboarding(user_id,reviewed_branding) VALUES('25000000-0000-4000-8000-000000000001',true);
INSERT INTO public.rv250_support_tickets(user_id,category,subject,message) VALUES('25000000-0000-4000-8000-000000000001','Bug','Fixture bug','Synthetic issue description');
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv250_support_tickets)=1;
 ASSERT (SELECT count(*) FROM public.rv250_deal_reminders())=7;
 ASSERT NOT EXISTS(SELECT 1 FROM public.rv250_deal_reminders() WHERE address IN ('Other brokerage','Own archived'));
 ASSERT NOT EXISTS(SELECT 1 FROM public.rv250_deal_reminders() WHERE address='Direct sold draft' AND milestone='Subject removal');
 ASSERT NOT EXISTS(SELECT 1 FROM public.rv250_deal_reminders() WHERE address='Own sold' AND milestone='Deposit due');
 ASSERT (SELECT missing_count FROM public.rv250_deal_reminders() WHERE address='Own accepted' AND milestone='Missing required documents')=1;
 UPDATE public.rv250_support_tickets SET status='Resolved';
 ASSERT NOT FOUND;
 BEGIN PERFORM public.rv250_launch_metrics(); RAISE EXCEPTION 'failure: non-owner metrics allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN INSERT INTO public.rv250_support_tickets(user_id,category,subject,message) VALUES('25000000-0000-4000-8000-000000000002','Bug','Spoof attempt','Synthetic issue description'); RAISE EXCEPTION 'failure: cross-account insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','25000000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv250_support_tickets)=0;
 ASSERT (SELECT count(*) FROM public.rv250_onboarding)=0;
 ASSERT NOT EXISTS(SELECT 1 FROM public.rv250_deal_reminders() WHERE address LIKE 'Own%');
END $$;
SELECT set_config('request.jwt.claim.sub','25000000-0000-4000-8000-000000000003',true);
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv250_support_tickets)=0;
 BEGIN PERFORM public.rv250_launch_metrics(); RAISE EXCEPTION 'failure: unverified metrics allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('rv250.verified','yes',true);
DO $$ BEGIN
 ASSERT (public.rv250_launch_metrics()->>'active_trials')::integer=1;
 ASSERT (SELECT count(*) FROM public.rv250_support_tickets)=1;
 UPDATE public.rv250_support_tickets SET status='Resolved',response='Issue resolved.';
 ASSERT FOUND;
END $$;
SELECT set_config('request.jwt.claim.sub','25000000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 ASSERT (SELECT response FROM public.rv250_support_tickets)='Issue resolved.';
END $$;
ROLLBACK;
