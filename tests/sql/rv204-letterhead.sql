-- Disposable database only. Run after 188 onboarding tests and migration 204.
UPDATE public.brokerages SET address='100 Test Street, Surrey, BC' WHERE id='10000000-0000-4000-8000-000000000001';
INSERT INTO public.agent_workspace_profiles(user_id,full_name) VALUES('20000000-0000-4000-8000-000000000001','Registered Administrator') ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE b jsonb; BEGIN
 b:=public.rv188_brand_get('10000000-0000-4000-8000-000000000001');
 ASSERT b->>'address'='100 Test Street, Surrey, BC';
 ASSERT b->>'manager_name'='Registered Administrator';
 b:=public.rv204_letterhead_save('10000000-0000-4000-8000-000000000001','Jane Manager');
 ASSERT b->>'manager_name'='Jane Manager' AND b->>'color'='#236734';
 BEGIN PERFORM public.rv204_letterhead_save('10000000-0000-4000-8000-000000000002','Wrong Manager'); RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 b:=public.rv188_brand_save('10000000-0000-4000-8000-000000000001','#123456','','');
 ASSERT b->>'manager_name'='Jane Manager';
 b:=public.rv204_letterhead_save('10000000-0000-4000-8000-000000000001','');
 ASSERT b->>'manager_name'='Registered Administrator';
END $$;
RESET ROLE;
SET ROLE service_role;
DO $$ BEGIN
 ASSERT (public.rv188_mail_brand('10000000-0000-4000-8000-000000000001')->>'address')='100 Test Street, Surrey, BC';
 ASSERT (public.rv188_mail_brand('10000000-0000-4000-8000-000000000002')->>'manager_name')='';
END $$;
RESET ROLE;
