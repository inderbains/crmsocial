-- Replace the two example values with the chosen DUMMY brokerage ID and its verified admin email.
-- Do not use a real brokerage or a client mailbox for this pilot.
BEGIN;
DO $$
DECLARE b uuid:='00000000-0000-0000-0000-000000000000'; admin_email text:='REPLACE_WITH_VERIFIED_TEST_ADMIN_EMAIL'; a uuid;
BEGIN
 SELECT u.id INTO STRICT a FROM auth.users u JOIN public.brokerage_members m ON m.user_id=u.id AND m.brokerage_id=b AND m.role='admin' WHERE lower(u.email)=lower(admin_email) AND public.rv147_admin(u.id,b);
 IF EXISTS(SELECT 1 FROM public.rv_managed_sender_identities WHERE brokerage_id=b AND active) THEN RAISE EXCEPTION 'Brokerage already has a managed identity; review registry'; END IF;
 INSERT INTO public.rv_managed_sender_identities(email,display_name,brokerage_id) VALUES('brokerage-test@realvolt.ca','RealVolt Test Brokerage',b);
 IF (SELECT count(*) FROM public.rv182g_brokerage_sender(a,b))<>1 THEN RAISE EXCEPTION 'Brokerage sender unavailable'; END IF;
END $$;
COMMIT;
SELECT 'PASS - test brokerage address assigned' AS result;
