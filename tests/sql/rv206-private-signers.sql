-- Isolated database integration test, never run against production.
BEGIN;
GRANT USAGE ON SCHEMA auth TO authenticated, anon;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated, anon;
INSERT INTO auth.users(id,email) VALUES
 ('20600000-0000-4000-8000-000000000001','signer-agent@example.test'),
 ('20600000-0000-4000-8000-000000000002','signer-manager@example.test'),
 ('20600000-0000-4000-8000-000000000003','signer-other@example.test');
-- One brokerage admin in the same office and a different agent.
INSERT INTO public.brokerages(id,name) VALUES('20600000-0000-4000-8000-000000000010','Test Signing Office');
INSERT INTO public.brokerage_members(user_id,brokerage_id,role) VALUES
 ('20600000-0000-4000-8000-000000000001','20600000-0000-4000-8000-000000000010','agent'),
 ('20600000-0000-4000-8000-000000000002','20600000-0000-4000-8000-000000000010','admin'),
 ('20600000-0000-4000-8000-000000000003','20600000-0000-4000-8000-000000000010','agent');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20600000-0000-4000-8000-000000000001',true);
INSERT INTO public.rv_signer_contacts(email,name) VALUES ('client@example.test','Private Client');
INSERT INTO public.rv_signer_contacts(user_id,email,name) VALUES ('20600000-0000-4000-8000-000000000001','client@example.test','Updated Client')
 ON CONFLICT(user_id,email) DO UPDATE SET name=excluded.name;
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv_signer_contacts)=1;
 ASSERT (SELECT name FROM public.rv_signer_contacts)='Updated Client';
END $$;
SELECT set_config('request.jwt.claim.sub','20600000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 ASSERT public.is_brokerage_admin('20600000-0000-4000-8000-000000000010');
 ASSERT (SELECT count(*) FROM public.rv_signer_contacts)=0;
 UPDATE public.rv_signer_contacts SET name='Stolen';
 ASSERT NOT FOUND;
 DELETE FROM public.rv_signer_contacts;
 ASSERT NOT FOUND;
 BEGIN
  INSERT INTO public.rv_signer_contacts(user_id,email,name) VALUES ('20600000-0000-4000-8000-000000000001','intrusion@example.test','Intrusion');
  RAISE EXCEPTION 'Expected owner policy rejection';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
INSERT INTO public.rv_signer_contacts(email,name) VALUES ('client@example.test','Manager’s Own Client');
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv_signer_contacts)=1;
 ASSERT (SELECT name FROM public.rv_signer_contacts)='Manager’s Own Client';
END $$;
SELECT set_config('request.jwt.claim.sub','20600000-0000-4000-8000-000000000003',true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.rv_signer_contacts)=0; END $$;
SELECT set_config('request.jwt.claim.sub','20600000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 ASSERT (SELECT name FROM public.rv_signer_contacts)='Updated Client';
 BEGIN
  UPDATE public.rv_signer_contacts SET user_id='20600000-0000-4000-8000-000000000003';
  RAISE EXCEPTION 'Expected ownership change rejection';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN ASSERT NOT has_table_privilege('anon','public.rv_signer_contacts','SELECT'); END $$;
RESET ROLE;
ROLLBACK;
