-- Tests run with actual application RPCs, actual base tables, and synthetic users.
CREATE FUNCTION pg_temp.check_true(ok boolean,msg text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'FAIL: %',msg; END IF; RAISE NOTICE 'PASS: %',msg; END $$;
CREATE FUNCTION pg_temp.expect_error(q text, pattern text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
 BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN IF SQLERRM !~* pattern THEN RAISE EXCEPTION 'Unexpected error (wanted %): %',pattern,SQLERRM; END IF; RAISE NOTICE 'PASS rejected: %',pattern; RETURN; END;
 RAISE EXCEPTION 'FAIL expected rejection: %',pattern;
END $$;
SELECT pg_temp.check_true((SELECT rv220_gst_status='Unconfirmed' AND rv220_deal_fee=0 FROM public.office_agents WHERE id='50000000-0000-0000-0000-000000000001'),'legacy profile starts with no invented fee or GST registration');
SELECT pg_temp.check_true(NOT has_function_privilege('authenticated','public.rv219_register_closing_pdf(uuid,uuid,text,text,text)','EXECUTE'),'archive RPC service-only');
SELECT pg_temp.check_true(NOT has_function_privilege('authenticated','public.rv220_legacy_authorize_payout(uuid,date)','EXECUTE'),'old payout RPC cannot be called directly');
SET ROLE service_role;
SELECT pg_temp.expect_error($q$SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','pending-fixture','cir',repeat('a',64))$q$,'Accepted reviewed packet required');
SELECT pg_temp.expect_error($q$SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000004','accepted-fixture','cir',repeat('a',64))$q$,'Authorized approved sale required');
SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','accepted-fixture','cir',repeat('a',64));
SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','accepted-fixture','cir',repeat('a',64));
SELECT public.rv219_register_closing_pdf('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001','accepted-fixture','cir',repeat('b',64));
RESET ROLE;
SELECT pg_temp.check_true((SELECT count(*)=2 AND max(version)=2 FROM public.rv219_closing_pdf_versions),'accepted files versioned and duplicate retry idempotent');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.deal_requirements WHERE deal_id='40000000-0000-0000-0000-000000000002' AND label='Commission Instruction Report — CIR (PDF)' AND NOT rv_required),'CIR remains optional');
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT pg_temp.expect_error($q$SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000002')$q$,'Assigned brokerage reviewer required');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
SELECT pg_temp.expect_error($q$SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000003')$q$,'actual received lawyer');
SELECT pg_temp.expect_error($q$SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000001')$q$,'actual received lawyer');
SELECT public.rv221_complete_with_review('40000000-0000-0000-0000-000000000002',current_date-1,'70000000-0000-0000-0000-000000000002');
SELECT pg_temp.check_true((SELECT rv_stage='Completed' AND NOT rv_funds_verified FROM public.deal_files WHERE id='40000000-0000-0000-0000-000000000002'),'legal completion changes only lifecycle, not received funds');
SELECT pg_temp.check_true((SELECT verified AND rv_verified_by=auth.uid() FROM public.deal_requirements WHERE deal_id='40000000-0000-0000-0000-000000000002' AND label='Lawyer completion letter'),'reviewed incoming PDF is linked and stamped');
SELECT pg_temp.expect_error($q$SELECT public.authorize_agent_payout('40000000-0000-0000-0000-000000000002',current_date)$q$,'actual commission receipt required');
SELECT pg_temp.expect_error($q$SELECT public.apply_agent_split('40000000-0000-0000-0000-000000000001')$q$,'Confirm the agent GST registration');
UPDATE public.office_agents SET rv220_gst_status='Registered',rv220_deal_fee=499,rv220_deal_fee_gst_rate=5 WHERE id='50000000-0000-0000-0000-000000000001';
SELECT public.apply_agent_split('40000000-0000-0000-0000-000000000001');
SELECT public.apply_agent_split('40000000-0000-0000-0000-000000000001');
SELECT pg_temp.check_true((SELECT commission_before_gst=16000 AND commission_gst=800 FROM public.agent_commission_allocations WHERE deal_id='40000000-0000-0000-0000-000000000001'),'registered 80% agent allocation and GST');
SELECT pg_temp.check_true((SELECT count(*)=1 AND sum(amount+gst)=523.95 FROM public.agent_deal_charges WHERE deal_id='40000000-0000-0000-0000-000000000001' AND rv220_plan_fee),'plan fee applies GST once');
SELECT public.authorize_agent_payout('40000000-0000-0000-0000-000000000001',current_date) AS payout_id \gset
SELECT pg_temp.check_true((SELECT gross=16000 AND gst=800 AND deductions=628.95 AND net=16171.05 FROM public.agent_payouts WHERE id=:'payout_id'),'payout reserves monthly fee and deal fee exactly once');
SELECT pg_temp.expect_error(format('SELECT public.prepare_office_cheque(%L,NULL,%L,%L,%L,current_date,NULL,%L)','30000000-0000-0000-0000-000000000002',:'payout_id','1001','Synthetic Agent','memo'),'Verify required documents');
UPDATE public.deal_requirements SET verified=true WHERE deal_id='40000000-0000-0000-0000-000000000001' AND label='Lawyer completion letter';
SELECT public.prepare_office_cheque('30000000-0000-0000-0000-000000000002',NULL,:'payout_id','1001','Synthetic Agent',current_date,NULL,'memo') AS cheque_id \gset
SELECT pg_temp.expect_error(format('SELECT public.rv220_reauthorize_unpaid(%L,%L)',:'payout_id','Recalculate fee'),'Void any prepared cheque');
SELECT pg_temp.expect_error(format('SELECT public.issue_office_cheque(%L)',:'cheque_id'),'explicitly approve commission cheque release');
SELECT pg_temp.check_true((SELECT status='Prepared' AND ledger_id IS NULL FROM public.office_cheques WHERE id=:'cheque_id'),'preparation does not post payment');
SELECT public.void_prepared_cheque(:'cheque_id','Test correction');
UPDATE public.office_agents SET rv220_gst_status='Not registered',rv220_deal_fee=300 WHERE id='50000000-0000-0000-0000-000000000001';
SELECT public.rv220_reauthorize_unpaid(:'payout_id','Synthetic registration correction');
SELECT pg_temp.check_true((SELECT gross=16000 AND gst=0 AND deductions=420 AND net=15580 FROM public.agent_payouts WHERE id=:'payout_id'),'unpaid reauthorization uses corrected GST and preserves monthly reservation');
SELECT pg_temp.expect_error($q$SELECT public.rv220_reauthorize_unpaid('90000000-0000-0000-0000-000000000001','Change paid payout')$q$,'Unpaid authorization');
SELECT pg_temp.expect_error($q$SELECT public.rv223_record_brokerage_share('40000000-0000-0000-0000-000000000003',current_date-1,'SHARE-001',true,'30000000-0000-0000-0000-000000000004')$q$,'Choose an active General account');
SELECT public.rv223_record_brokerage_share('40000000-0000-0000-0000-000000000003',current_date-1,'SHARE-001',true,'30000000-0000-0000-0000-000000000003') AS general_id \gset
SELECT pg_temp.check_true(public.rv223_record_brokerage_share('40000000-0000-0000-0000-000000000003',current_date-1,'SHARE-001',true,'30000000-0000-0000-0000-000000000003')=:'general_id','same transfer is idempotent');
SELECT pg_temp.check_true((SELECT account_id='30000000-0000-0000-0000-000000000003' AND amount=5000 FROM public.office_ledger WHERE id=:'general_id'),'selected General account credited exactly once');
SELECT pg_temp.check_true((SELECT sum(amount)=0 FROM public.office_ledger WHERE deal_id='40000000-0000-0000-0000-000000000003' AND account_id='30000000-0000-0000-0000-000000000001'),'Trust file settles to zero');
SELECT '20000000-0000-0000-0000-000000000001/30000000-0000-0000-0000-000000000002/80000000-0000-0000-0000-000000000003/receipt.pdf' AS evidence_path \gset
INSERT INTO storage.objects(bucket_id,name) VALUES ('rv-bank-evidence',:'evidence_path');
INSERT INTO public.rv222_bank_evidence(ledger_id,brokerage_id,account_id,file_name,storage_path,created_by)
 VALUES('80000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','receipt.pdf',:'evidence_path',auth.uid());
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.rv222_bank_evidence),'authorized evidence accessible');
UPDATE storage.objects SET name=name||'-changed' WHERE bucket_id='rv-bank-evidence' AND name=:'evidence_path';
DELETE FROM storage.objects WHERE bucket_id='rv-bank-evidence' AND name=:'evidence_path';
SELECT pg_temp.check_true((SELECT count(*)=1 FROM storage.objects WHERE bucket_id='rv-bank-evidence' AND name=:'evidence_path'),'legacy broad storage policy cannot overwrite/delete evidence');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.rv222_bank_evidence),'other brokerage cannot read evidence metadata');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM storage.objects WHERE bucket_id='rv-bank-evidence'),'other brokerage cannot read evidence storage');
SELECT pg_temp.expect_error(format('INSERT INTO storage.objects(bucket_id,name) VALUES (%L,%L)','rv-bank-evidence',:'evidence_path'||'-attack'),'row-level security');
RESET ROLE;
SELECT pg_temp.check_true((SELECT amount=21000 FROM public.office_ledger WHERE id='80000000-0000-0000-0000-000000000003'),'evidence attachment never changes ledger amount');
SELECT pg_temp.check_true((SELECT status='Paid' AND net=16000 AND gst=0 FROM public.agent_payouts WHERE id='90000000-0000-0000-0000-000000000001'),'old paid payout unchanged');
SELECT 'PASS migrations 219–224 integration checks' AS result;

-- Extend the same disposable database to the correction and final-report migrations.
\ir ../../supabase/225_targeted_document_corrections.sql
\ir ../../supabase/226_annual_deal_cap_gst_reports.sql
BEGIN;
SET session_replication_role=replica;
INSERT INTO public.deal_files(id,user_id,brokerage_id,kind,address,review_status,rv_stage,rv_firm_date,contract_date,completion_date,sale_price,buyer_name,seller_name,representation,transaction_number)
 VALUES('40000000-0000-0000-0000-000000000015','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Sale','Synthetic correction file','Submitted','Sold',current_date-1,current_date-2,current_date,500000,'Buyer','Seller','listing',900);
INSERT INTO public.deal_documents(id,deal_id,name,path) VALUES
 ('70000000-0000-0000-0000-000000000015','40000000-0000-0000-0000-000000000015','Approved.pdf','10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000015/approved.pdf'),
 ('70000000-0000-0000-0000-000000000016','40000000-0000-0000-0000-000000000015','Wrong.pdf','10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000015/wrong.pdf'),
 ('70000000-0000-0000-0000-000000000017','40000000-0000-0000-0000-000000000015','Replacement.pdf','10000000-0000-0000-0000-000000000002/40000000-0000-0000-0000-000000000015/replacement.pdf');
INSERT INTO storage.objects(bucket_id,name) SELECT 'transaction-files',path FROM public.deal_documents WHERE deal_id='40000000-0000-0000-0000-000000000015';
INSERT INTO public.deal_requirements(id,deal_id,label,document_id,verified,rv_phase,rv_required) VALUES
 ('71000000-0000-0000-0000-000000000015','40000000-0000-0000-0000-000000000015','Approved document','70000000-0000-0000-0000-000000000015',true,'firm',true),
 ('71000000-0000-0000-0000-000000000016','40000000-0000-0000-0000-000000000015','Receipt of funds','70000000-0000-0000-0000-000000000016',false,'firm',true),
 ('71000000-0000-0000-0000-000000000017','40000000-0000-0000-0000-000000000015','Optional addendum',NULL,false,'firm',false);
-- A prior synthetic settled statement used most of the annual deal-fee cap.
UPDATE public.agent_payouts SET snapshot=jsonb_build_object('charges',jsonb_build_array(jsonb_build_object('description','Deal fee','amount',9800,'gst',490,'rv220_plan_fee',true),jsonb_build_object('description','Monthly office fee','amount',1000,'gst',50))) WHERE id='90000000-0000-0000-0000-000000000001';
SET session_replication_role=origin;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
UPDATE public.deal_files SET review_status='Changes requested',review_notes='Replace Receipt of funds' WHERE id='40000000-0000-0000-0000-000000000015';
SELECT pg_temp.check_true((SELECT count(*)=1 AND bool_and(label='Receipt of funds') FROM public.deal_requirements WHERE deal_id='40000000-0000-0000-0000-000000000015' AND rv225_correction_requested),'only unapproved required receipt is returned');
SELECT pg_temp.check_true((SELECT verified AND NOT rv225_correction_requested FROM public.deal_requirements WHERE id='71000000-0000-0000-0000-000000000015'),'checked approval survives request');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000002',false);
SELECT pg_temp.expect_error($q$UPDATE public.deal_files SET review_status='Submitted' WHERE id='40000000-0000-0000-0000-000000000015'$q$,'Replace the documents requested');
SELECT pg_temp.expect_error($q$SELECT public.rv225_replace_requested_doc('40000000-0000-0000-0000-000000000015','71000000-0000-0000-0000-000000000015','70000000-0000-0000-0000-000000000017')$q$,'not awaiting correction');
SELECT public.rv225_replace_requested_doc('40000000-0000-0000-0000-000000000015','71000000-0000-0000-0000-000000000016','70000000-0000-0000-0000-000000000017');
SELECT pg_temp.check_true((SELECT document_id='70000000-0000-0000-0000-000000000017' AND NOT verified AND NOT rv225_correction_requested FROM public.deal_requirements WHERE id='71000000-0000-0000-0000-000000000016'),'replacement retains pending verification but clears correction gate');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,false)),'own agent sees only actual ledger-confirmed payout');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000003',false);
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,true)),'other brokerage cannot access paid reports');
SELECT set_config('request.jwt.claim.sub','10000000-0000-0000-0000-000000000001',false);
UPDATE public.office_agents SET rv226_annual_deal_cap=10000,rv220_deal_fee=499,rv220_gst_status='Registered',commission_gst_rate=5 WHERE id='50000000-0000-0000-0000-000000000001';
SELECT public.rv220_reauthorize_unpaid(:'payout_id','Synthetic annual cap correction');
SELECT pg_temp.check_true((SELECT amount=200 AND gst=10 FROM public.agent_deal_charges WHERE deal_id='40000000-0000-0000-0000-000000000001' AND rv220_plan_fee),'partial last fee leaves exactly 10000 before GST; recurring fee excluded');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,true)),'office report includes paid not unpaid authorizations');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.rv226_paid_commission_report(current_date-10,current_date,NULL,false)),'admin personal report does not reveal other agents');
RESET ROLE;
SELECT pg_temp.check_true(public.rv226_used_deal_cap('50000000-0000-0000-0000-000000000001',NULL,current_date)=10000,'authorized fee reserves cap');
SELECT pg_temp.check_true(public.rv226_used_deal_cap('50000000-0000-0000-0000-000000000001',NULL,(current_date+interval '1 year')::date)=0,'cap starts again in new calendar year');
ROLLBACK;
SELECT 'PASS migrations 225 and 226 disposable integration checks' AS result;
