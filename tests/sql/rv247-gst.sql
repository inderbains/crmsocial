DO $$
DECLARE blocked boolean;
BEGIN
 IF (SELECT gst_rate FROM public.deal_files WHERE id=1)<>0
 OR (SELECT gst FROM public.agent_deal_charges WHERE id=1)<>0
 OR (SELECT gst FROM public.agent_monthly_bills WHERE id=1)<>0 THEN
   RAISE EXCEPTION 'Historical GST data was rewritten';
 END IF;
 UPDATE public.deal_files SET notes='historical notes' WHERE id=1;
 UPDATE public.agent_monthly_bills SET status='Paid' WHERE id=1;
 INSERT INTO public.deal_files(id,kind,listing_commission,selling_commission) VALUES(2,'Sale',20000,15000);
 INSERT INTO public.deal_files(id,kind,gst_rate) VALUES(3,'Listing',0);
 blocked:=false;
 BEGIN INSERT INTO public.deal_files(id,kind,gst_rate) VALUES(4,'Sale',0);
 EXCEPTION WHEN raise_exception THEN blocked:=SQLERRM LIKE 'BC sale commission%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Zero GST sale accepted'; END IF;
 blocked:=false;
 BEGIN UPDATE public.deal_files SET gst_rate=0 WHERE id=2;
 EXCEPTION WHEN raise_exception THEN blocked:=SQLERRM LIKE 'BC sale commission%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Zero GST update accepted'; END IF;
 INSERT INTO public.agent_deal_charges VALUES(2,'Office fee','Deal fee',499,24.95,true);
 INSERT INTO public.agent_deal_charges VALUES(3,'Other expense','Non-taxable adjustment',100,0,false);
 blocked:=false;
 BEGIN INSERT INTO public.agent_deal_charges VALUES(4,'Office fee','Monthly fee',100,0,false);
 EXCEPTION WHEN raise_exception THEN blocked:=SQLERRM LIKE 'Taxable brokerage fees%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Zero GST manual office fee accepted'; END IF;
 blocked:=false;
 BEGIN INSERT INTO public.agent_deal_charges VALUES(5,'Office deduction','Transaction fee',100,0,false);
 EXCEPTION WHEN raise_exception THEN blocked:=SQLERRM LIKE 'Taxable brokerage fees%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Deal fee mislabeled as deduction accepted'; END IF;
 UPDATE public.agent_deal_charges SET gst=5 WHERE id=1;
 INSERT INTO public.office_agents(id,monthly_office_fee,commission_gst_rate) VALUES(1,100,0);
 blocked:=false;
 BEGIN UPDATE public.office_agents SET fee_gst_rate=0 WHERE id=1;
 EXCEPTION WHEN raise_exception THEN blocked:=SQLERRM LIKE 'BC brokerage monthly fees%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Monthly plan zero GST accepted'; END IF;
 INSERT INTO public.agent_monthly_bills(id,category,amount,gst) VALUES(2,'Office fee',100,5);
 blocked:=false;
 BEGIN INSERT INTO public.agent_monthly_bills(id,category,amount,gst) VALUES(3,'Software fee',100,0);
 EXCEPTION WHEN raise_exception THEN blocked:=SQLERRM LIKE 'BC brokerage monthly fee charges%'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Monthly fee missing GST accepted'; END IF;
 IF (SELECT commission_gst_rate FROM public.office_agents WHERE id=1)<>0
 THEN RAISE EXCEPTION 'Nonregistered agent GST was modified'; END IF;
END $$;
SELECT 'PASS: prospective GST enforcement and historical record preservation' AS result;
