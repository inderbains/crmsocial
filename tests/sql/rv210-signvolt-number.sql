-- Disposable CI only. Tests the actual number reservation function and trigger.
BEGIN;
INSERT INTO auth.users(id,email) VALUES ('21000000-0000-4000-8000-000000000001','number-owner@example.test');
INSERT INTO public.sign_envelopes(id,user_id,title,status,completed_at) VALUES
 ('21000000-0000-4000-8000-000000000010','21000000-0000-4000-8000-000000000001','First','Completing',now()),
 ('21000000-0000-4000-8000-000000000020','21000000-0000-4000-8000-000000000001','Second','Completing',now()),
 ('21000000-0000-4000-8000-000000000030','21000000-0000-4000-8000-000000000001','Existing','Completed',now()),
 ('21000000-0000-4000-8000-000000000040','21000000-0000-4000-8000-000000000001','Not ready','Completing',now());
INSERT INTO public.sign_recipients(envelope_id,name,email,signing_order,status) VALUES
 ('21000000-0000-4000-8000-000000000010','Client','client@example.test',1,'Signed'),
 ('21000000-0000-4000-8000-000000000020','Client','client@example.test',1,'Signed'),
 ('21000000-0000-4000-8000-000000000030','Client','client@example.test',1,'Signed'),
 ('21000000-0000-4000-8000-000000000040','Client','client@example.test',1,'Invited');
DO $$ BEGIN
 ASSERT NOT has_function_privilege('authenticated','public.rv210_reserve_document_number(uuid)','EXECUTE');
 ASSERT NOT has_function_privilege('anon','public.rv210_reserve_document_number(uuid)','EXECUTE');
 ASSERT has_function_privilege('service_role','public.rv210_reserve_document_number(uuid)','EXECUTE');
 ASSERT NOT has_sequence_privilege('service_role','public.rv210_document_number_seq','USAGE');
 ASSERT NOT has_sequence_privilege('authenticated','public.rv210_document_number_seq','USAGE');
END $$;
SET ROLE service_role;
SELECT set_config('rv210.first',public.rv210_reserve_document_number('21000000-0000-4000-8000-000000000010'),true);
SELECT set_config('rv210.second',public.rv210_reserve_document_number('21000000-0000-4000-8000-000000000020'),true);
DO $$ BEGIN
 ASSERT current_setting('rv210.first') ~ '^SV-[0-9]{12}$';
 ASSERT current_setting('rv210.second') ~ '^SV-[0-9]{12}$';
 ASSERT current_setting('rv210.first') <> current_setting('rv210.second');
 ASSERT public.rv210_reserve_document_number('21000000-0000-4000-8000-000000000010')=current_setting('rv210.first');
 BEGIN
  PERFORM public.rv210_reserve_document_number('21000000-0000-4000-8000-000000000030');
  RAISE EXCEPTION 'Unexpectedly assigned a number to legacy file';
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='All signatures must be recorded before assigning a document number'; END;
 BEGIN
  PERFORM public.rv210_reserve_document_number('21000000-0000-4000-8000-000000000040');
  RAISE EXCEPTION 'Unexpectedly assigned a number before signing';
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='All signatures must be recorded before assigning a document number'; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT document_number FROM public.sign_envelopes WHERE id='21000000-0000-4000-8000-000000000010')=current_setting('rv210.first');
 BEGIN
  UPDATE public.sign_envelopes SET document_number='SV-999999999999' WHERE id='21000000-0000-4000-8000-000000000010';
  RAISE EXCEPTION 'Unexpectedly changed a reserved number';
 EXCEPTION WHEN raise_exception THEN ASSERT SQLERRM='SignVolt document numbers are immutable'; END;
 ASSERT (SELECT document_number FROM public.sign_envelopes WHERE id='21000000-0000-4000-8000-000000000030') IS NULL;
END $$;
UPDATE public.sign_envelopes SET status='Completed',final_path='final.pdf',certificate_path='cert.pdf',final_sha256=repeat('c',64) WHERE id='21000000-0000-4000-8000-000000000010';
DO $$ BEGIN
 ASSERT public.rv210_reserve_document_number('21000000-0000-4000-8000-000000000010')=current_setting('rv210.first');
END $$;
ROLLBACK;
