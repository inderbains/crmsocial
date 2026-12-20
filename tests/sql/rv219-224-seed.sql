-- Represent existing retained files and actual booked balances before upgrade.
-- Bypass workflow INSERT guards only for this synthetic historical setup;
-- all triggers and RLS are enabled for the tested upgrade and RPC calls.
SET session_replication_role=replica;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
 ('10000000-0000-0000-0000-000000000001','reviewer@example.test',now()),
 ('10000000-0000-0000-0000-000000000002','agent@example.test',now()),
 ('10000000-0000-0000-0000-000000000003','other@example.test',now()),
 ('10000000-0000-0000-0000-000000000004','unassigned@example.test',now());
INSERT INTO public.brokerages(id,name) VALUES ('20000000-0000-0000-0000-000000000001','Test brokerage'),('20000000-0000-0000-0000-000000000002','Other brokerage');
INSERT INTO public.brokerage_members VALUES
 ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','admin'),
 ('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','agent'),
 ('10000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000002','admin'),
 ('10000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000001','admin');
INSERT INTO public.transaction_reviewers VALUES ('10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000001');
INSERT INTO public.office_agents(id,brokerage_id,user_id,full_name,email,gst_number,reviewer_id,status,start_date,agent_split,monthly_office_fee,monthly_software_fee,monthly_board_fee,billing_method)
VALUES ('50000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','Synthetic Agent','agent@example.test','123456789RT0001','10000000-0000-0000-0000-000000000001','Active',date_trunc('month',current_date)::date,80,100,0,0,'Cheque deduction');
INSERT INTO public.office_bank_accounts(id,brokerage_id,name,kind,opening_date) VALUES
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Trust','Trust',current_date-30),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','General 1','Operating',current_date-30),
 ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','General 2','Operating',current_date-30),
 ('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000002','Foreign General','Operating',current_date-30);
INSERT INTO public.brokerage_lawyers(id,brokerage_id,name,email,created_by) VALUES
 ('60000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','Buyer Counsel','buyer@example.test','10000000-0000-0000-0000-000000000001'),
 ('60000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Seller Counsel','seller@example.test','10000000-0000-0000-0000-000000000001');
INSERT INTO public.deal_files(id,user_id,brokerage_id,kind,address,review_status,rv_stage,rv_firm_date,rv_completed_date,rv_funds_verified,rv_completion_letter,rv_post_firm_details_confirmed,buyer_lawyer_id,seller_lawyer_id,buyer_name,seller_name,sale_price,contract_date,completion_date,representation,listing_commission,selling_commission,deposit_holder,deposit_brokerage,deposit_amount,gst_rate)
VALUES
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Sale','Test external sale','Approved','Completed',current_date-7,current_date-1,true,'70000000-0000-0000-0000-000000000001',true,'60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000002','Test buyer','Test seller',500000,current_date-10,current_date-1,'listing',20000,0,'other_brokerage','External brokerage',0,5),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Sale','Test pending completion','Approved','Sold',current_date-7,NULL,false,NULL,true,'60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000002','Test buyer','Test seller',500000,current_date-10,current_date-1,'listing',20000,0,'other_brokerage','External brokerage',0,5),
 ('40000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','Sale','Test paid Trust sale','Approved','Completed',current_date-7,current_date-1,true,'70000000-0000-0000-0000-000000000004',true,'60000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000002','Test buyer','Test seller',500000,current_date-10,current_date-1,'listing',20000,0,'our_brokerage','',21000,5);
INSERT INTO public.deal_documents(id,deal_id,name,path) VALUES
 ('70000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','Received lawyer completion.pdf','test/actual-1.pdf'),
 ('70000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002','Received lawyer confirmation.pdf','test/actual-2.pdf'),
 ('70000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000002','Letter to Complete - Seller - V1.pdf','test/outgoing.pdf'),
 ('70000000-0000-0000-0000-000000000004','40000000-0000-0000-0000-000000000003','Received lawyer letter.pdf','test/actual-3.pdf');
INSERT INTO storage.objects(bucket_id,name) SELECT 'transaction-files',path FROM public.deal_documents;
INSERT INTO public.deal_requirements(deal_id,label,document_id,verified,rv_phase,rv_required)
VALUES ('40000000-0000-0000-0000-000000000001','Lawyer completion letter','70000000-0000-0000-0000-000000000001',false,'completion',true);
INSERT INTO public.office_ledger(id,brokerage_id,account_id,deal_id,entry_date,description,amount,reference) VALUES
 ('80000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',current_date-1,'Synthetic Trust receipt',21000,'REF-RECEIPT'),
 ('80000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',current_date-1,'Synthetic agent payout',16000*-1,'REF-PAID'),
 ('80000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001',current_date-1,'External receipt',21000,'REF-EXT');
UPDATE public.deal_files SET rv105_receipt_ledger_id='80000000-0000-0000-0000-000000000001',rv108_commission_receipt_id='80000000-0000-0000-0000-000000000001' WHERE id='40000000-0000-0000-0000-000000000003';
INSERT INTO public.agent_payouts(id,brokerage_id,profile_id,deal_id,gross,gst,deductions,net,snapshot,status,authorized_by,paid_date,ledger_id)
VALUES ('90000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000003',16000,0,0,16000,'{}','Paid','10000000-0000-0000-0000-000000000001',current_date-1,'80000000-0000-0000-0000-000000000002');
INSERT INTO public.closing_deliveries(deal_id,brokerage_id,side,recipient_email,recipient_name,request_key,payload_hash,payload,status,created_by)
VALUES ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','seller','seller@example.test','Seller Counsel','accepted-fixture','fixture','{}','accepted','10000000-0000-0000-0000-000000000001'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','seller','seller@example.test','Seller Counsel','pending-fixture','fixture','{}','pending','10000000-0000-0000-0000-000000000001');
INSERT INTO storage.objects(bucket_id,name) SELECT 'transaction-files','rv-system/40000000-0000-0000-0000-000000000002/closing/seller/cir/'||repeat(c,64)||'.pdf' FROM (VALUES('a'),('b')) AS v(c);
SET session_replication_role=origin;
