-- Execute against the real SignVolt baseline and new direct-link migration in disposable CI.
BEGIN;
INSERT INTO auth.users(id,email) VALUES('20800000-0000-4000-8000-000000000001','signvolt-owner@example.test');
INSERT INTO public.sign_envelopes(id,user_id,title,status,expires_at,sequential)
 VALUES('20800000-0000-4000-8000-000000000010','20800000-0000-4000-8000-000000000001','Test request','Sent',now()+interval '1 day',true);
INSERT INTO public.sign_recipients(id,envelope_id,name,email,signing_order,status,token_hash,invited_at)
 VALUES
 ('20800000-0000-4000-8000-000000000011','20800000-0000-4000-8000-000000000010','First signer','one@example.test',1,'Invited',repeat('a',64),now()),
 ('20800000-0000-4000-8000-000000000012','20800000-0000-4000-8000-000000000010','Second signer','two@example.test',2,'Invited',repeat('b',64),now());
DO $$ BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.sign_open_link(uuid,text,text)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.sign_open_link(uuid,text,text)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.sign_open_link(uuid,text,text)','EXECUTE');
 ASSERT NOT public.sign_open_link('20800000-0000-4000-8000-000000000011',repeat('b',64),repeat('c',64));
 ASSERT NOT public.sign_open_link('20800000-0000-4000-8000-000000000011',repeat('a',64),'bad');
 ASSERT NOT public.sign_open_link('20800000-0000-4000-8000-000000000012',repeat('b',64),repeat('d',64));
END $$;
SET ROLE service_role;
DO $$ BEGIN
 ASSERT public.sign_open_link('20800000-0000-4000-8000-000000000011',repeat('a',64),repeat('c',64));
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT EXISTS(SELECT 1 FROM public.sign_recipients WHERE id='20800000-0000-4000-8000-000000000011' AND status='Viewed' AND session_hash=repeat('c',64) AND session_expires_at>now() AND link_accessed_at IS NOT NULL AND verified_at IS NULL AND signed_at IS NULL);
 ASSERT EXISTS(SELECT 1 FROM public.sign_events WHERE recipient_id='20800000-0000-4000-8000-000000000011' AND event='Signing invitation link accessed' AND details->>'otp_verified'='false');
 ASSERT public.sign_open_link('20800000-0000-4000-8000-000000000011',repeat('a',64),repeat('e',64));
 ASSERT (SELECT count(*) FROM public.sign_events WHERE recipient_id='20800000-0000-4000-8000-000000000011' AND event='Signing invitation link accessed')=1;
 -- An older session fails even though the invitation has been reopened.
 BEGIN PERFORM public.sign_submit_values('20800000-0000-4000-8000-000000000011',repeat('c',64),'{}','First signer','Consent','',''); RAISE EXCEPTION 'stale session accepted'; EXCEPTION WHEN raise_exception THEN IF SQLERRM='stale session accepted' THEN RAISE; END IF; END;
 ASSERT public.sign_submit_values('20800000-0000-4000-8000-000000000011',repeat('e',64),'{}','First signer','Consent','','')='20800000-0000-4000-8000-000000000010';
 ASSERT public.sign_open_link('20800000-0000-4000-8000-000000000012',repeat('b',64),repeat('d',64));
END $$;
UPDATE public.sign_recipients SET token_hash=repeat('f',64),session_hash=NULL WHERE id='20800000-0000-4000-8000-000000000012';
DO $$ BEGIN
 ASSERT NOT public.sign_open_link('20800000-0000-4000-8000-000000000012',repeat('b',64),repeat('d',64));
 ASSERT public.sign_open_link('20800000-0000-4000-8000-000000000012',repeat('f',64),repeat('d',64));
END $$;
UPDATE public.sign_envelopes SET expires_at=now()-interval '1 hour' WHERE id='20800000-0000-4000-8000-000000000010';
DO $$ BEGIN ASSERT NOT public.sign_open_link('20800000-0000-4000-8000-000000000012',repeat('f',64),repeat('d',64)); END $$;
UPDATE public.sign_envelopes SET expires_at=now()+interval '1 hour',status='Voided' WHERE id='20800000-0000-4000-8000-000000000010';
DO $$ BEGIN ASSERT NOT public.sign_open_link('20800000-0000-4000-8000-000000000012',repeat('f',64),repeat('d',64)); END $$;
ROLLBACK;
