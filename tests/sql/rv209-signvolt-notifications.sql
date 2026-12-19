-- Disposable CI only. Real SignVolt migrations 012, 208 and 209 are loaded.
BEGIN;
INSERT INTO auth.users(id,email) VALUES
 ('20900000-0000-4000-8000-000000000001','sign-notify-owner@example.test'),
 ('20900000-0000-4000-8000-000000000002','sign-notify-manager@example.test'),
 ('20900000-0000-4000-8000-000000000003','sign-notify-other-agent@example.test');
INSERT INTO public.brokerages(id,name) VALUES('20900000-0000-4000-8000-000000000004','Notification test office');
INSERT INTO public.brokerage_members(user_id,brokerage_id,role) VALUES
 ('20900000-0000-4000-8000-000000000001','20900000-0000-4000-8000-000000000004','agent'),
 ('20900000-0000-4000-8000-000000000002','20900000-0000-4000-8000-000000000004','admin'),
 ('20900000-0000-4000-8000-000000000003','20900000-0000-4000-8000-000000000004','agent');
INSERT INTO public.sign_envelopes(id,user_id,brokerage_id,title,status,expires_at,sequential)
 VALUES('20900000-0000-4000-8000-000000000010','20900000-0000-4000-8000-000000000001','20900000-0000-4000-8000-000000000004','Test signing notification','Sent',now()+interval '1 day',true);
INSERT INTO public.sign_recipients(id,envelope_id,name,email,signing_order,status,token_hash,invited_at)
 VALUES('20900000-0000-4000-8000-000000000011','20900000-0000-4000-8000-000000000010','Client','client@example.test',1,'Invited',repeat('a',64),now());
DO $$ BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.rv209_document_opened(uuid,text,text)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.rv209_document_opened(uuid,text,text)','EXECUTE');
 ASSERT NOT has_table_privilege('authenticated','public.rv_signvolt_notifications','INSERT');
 ASSERT NOT has_column_privilege('authenticated','public.rv_signvolt_notifications','title','UPDATE');
 ASSERT NOT public.rv209_document_opened('20900000-0000-4000-8000-000000000011',repeat('a',64),repeat('b',64));
 ASSERT public.sign_open_link('20900000-0000-4000-8000-000000000011',repeat('a',64),repeat('b',64));
 ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications)=0;
 ASSERT NOT public.rv209_document_opened('20900000-0000-4000-8000-000000000011',repeat('a',64),repeat('c',64));
 ASSERT NOT public.rv209_document_opened('20900000-0000-4000-8000-000000000011',repeat('c',64),repeat('b',64));
END $$;
SET ROLE service_role;
DO $$ BEGIN
 ASSERT public.rv209_document_opened('20900000-0000-4000-8000-000000000011',repeat('a',64),repeat('b',64));
 ASSERT public.rv209_document_opened('20900000-0000-4000-8000-000000000011',repeat('a',64),repeat('b',64));
 ASSERT public.sign_submit_values('20900000-0000-4000-8000-000000000011',repeat('b',64),'{}','Client','Consent','','')='20900000-0000-4000-8000-000000000010';
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications)=2;
 ASSERT (SELECT count(*) FROM public.sign_events WHERE event='Document opened')=1;
 ASSERT EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE event_type='opened' AND signer_name='Client');
 ASSERT EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE event_type='signed' AND signer_name='Client');
 ASSERT NOT EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE event_type='completed');
END $$;
UPDATE public.sign_envelopes SET status='Completed',final_path='final.pdf',certificate_path='cert.pdf',final_sha256=repeat('c',64) WHERE id='20900000-0000-4000-8000-000000000010';
UPDATE public.sign_envelopes SET status='Completed' WHERE id='20900000-0000-4000-8000-000000000010';
UPDATE public.sign_recipients SET status='Signed' WHERE id='20900000-0000-4000-8000-000000000011';
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications)=3; END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20900000-0000-4000-8000-000000000002',true);
DO $$ BEGIN
 ASSERT public.is_brokerage_admin('20900000-0000-4000-8000-000000000004');
 ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications)=0;
 UPDATE public.rv_signvolt_notifications SET read_at=now();ASSERT NOT FOUND;
END $$;
SELECT set_config('request.jwt.claim.sub','20900000-0000-4000-8000-000000000003',true);
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications)=0; END $$;
SELECT set_config('request.jwt.claim.sub','20900000-0000-4000-8000-000000000001',true);
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications WHERE read_at IS NULL)=3;
 UPDATE public.rv_signvolt_notifications SET read_at=now() WHERE event_type='opened';
 ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications WHERE read_at IS NULL)=2;
 ASSERT (SELECT count(*) FROM public.rv_signvolt_notifications)=3;
END $$;
RESET ROLE;
ROLLBACK;
