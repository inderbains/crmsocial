DO $$ BEGIN
 IF has_function_privilege('authenticated','public.rv230_can_prepare_closing(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Closing authorizer exposed to clients'; END IF;
 IF NOT has_function_privilege('service_role','public.rv230_can_prepare_closing(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Server authorization unavailable'; END IF;
 IF NOT public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007') THEN RAISE EXCEPTION 'Sole admin denied'; END IF;
 IF NOT public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002') THEN RAISE EXCEPTION 'Assigned reviewer denied'; END IF;
 IF public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001') THEN RAISE EXCEPTION 'Ordinary agent allowed'; END IF;
 IF public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000002') THEN RAISE EXCEPTION 'Cross brokerage allowed'; END IF;
 IF public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000003') THEN RAISE EXCEPTION 'Unassigned same brokerage admin allowed'; END IF;
 IF public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000003') THEN RAISE EXCEPTION 'Draft allowed'; END IF;
END $$;
SET ROLE service_role;
DO $$ DECLARE doc uuid; replay uuid; BEGIN
 BEGIN
  PERFORM public.rv219_register_closing_pdf('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','pending-fixture','cir',repeat('a',64));
  RAISE EXCEPTION 'Unsent packet filed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Accepted reviewed packet required' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.rv219_register_closing_pdf('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000002','accepted-fixture','cir',repeat('a',64));
  RAISE EXCEPTION 'Unauthorized archive';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Authorized approved sale required' THEN RAISE; END IF; END;
 doc:=public.rv219_register_closing_pdf('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','accepted-fixture','cir',repeat('a',64));
 replay:=public.rv219_register_closing_pdf('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','accepted-fixture','cir',repeat('a',64));
 IF doc IS NULL OR doc IS DISTINCT FROM replay THEN RAISE EXCEPTION 'Archive not idempotent'; END IF;
 BEGIN
  PERFORM public.rv099_register_statement('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','60000000-0000-0000-0000-000000000007');
  RAISE EXCEPTION 'Uncompleted payout statement filed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Authorized completed sale required' THEN RAISE; END IF; END;
END $$;
RESET ROLE;
SELECT set_config('realvolt.lifecycle_rpc','yes',false);
UPDATE public.deal_files SET rv_stage='Completed',rv_completed_date=current_date,rv_completion_letter='80000000-0000-0000-0000-000000000007',rv_funds_verified=true WHERE id='90000000-0000-0000-0000-000000000007';
SELECT set_config('realvolt.lifecycle_rpc','no',false);
SET ROLE service_role;
DO $$ BEGIN
 BEGIN
  PERFORM public.rv099_register_statement('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','60000000-0000-0000-0000-000000000007');
  RAISE EXCEPTION 'Unpaid payout statement filed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Actual recorded agent payment required' THEN RAISE; END IF; END;
END $$;
RESET ROLE;
INSERT INTO public.agent_payouts VALUES ('60000000-0000-0000-0000-000000000007','90000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000000','Paid',current_date,'60000000-0000-0000-0000-000000000008');
INSERT INTO storage.objects VALUES('transaction-files','rv-system/90000000-0000-0000-0000-000000000007/completion/commission-60000000-0000-0000-0000-000000000007.pdf');
SET ROLE service_role;
SELECT public.rv099_register_statement('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','60000000-0000-0000-0000-000000000007');
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.rv219_closing_pdf_versions)<>1 THEN RAISE EXCEPTION 'Duplicate version'; END IF;
 IF (SELECT count(*) FROM public.deal_documents WHERE name='Internal_Commission_Payable_Statement.pdf')<>1 THEN RAISE EXCEPTION 'Statement not registered'; END IF;
 UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id='00000000-0000-0000-0000-000000000007';
 IF public.rv230_can_prepare_closing('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007') THEN RAISE EXCEPTION 'Banned sole admin allowed'; END IF;
END $$;
