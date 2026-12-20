-- Migration must backfill one notice and never change approval state.
DO $$ BEGIN
 IF (SELECT count(*) FROM public.rv_transaction_notifications WHERE recipient_id='00000000-0000-0000-0000-000000000007')<>1 THEN RAISE EXCEPTION 'Missing or duplicate backfill'; END IF;
 IF (SELECT review_status FROM public.deal_files WHERE id='90000000-0000-0000-0000-000000000007')<>'Submitted' THEN RAISE EXCEPTION 'Migration approved the file'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',false);
DO $$ BEGIN
 BEGIN
  UPDATE public.deal_files SET review_status='Approved' WHERE id='90000000-0000-0000-0000-000000000007';
  RAISE EXCEPTION 'Unverified documents approved';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM NOT LIKE 'Verify all mandatory compliance documents%' THEN RAISE; END IF;
 END;
 UPDATE public.deal_requirements SET verified=true WHERE deal_id='90000000-0000-0000-0000-000000000007';
 BEGIN
  UPDATE public.deal_files SET review_status='Approved',sale_price=21 WHERE id='90000000-0000-0000-0000-000000000007';
  RAISE EXCEPTION 'Reviewer changed sale price';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Reviewers cannot alter agent details' THEN RAISE; END IF; END;
 UPDATE public.deal_files SET review_status='Changes requested',review_notes='Correct one document' WHERE id='90000000-0000-0000-0000-000000000007';
 UPDATE public.deal_files SET review_status='Submitted' WHERE id='90000000-0000-0000-0000-000000000007';
 UPDATE public.deal_files SET review_status='Approved' WHERE id='90000000-0000-0000-0000-000000000007';
 IF (SELECT review_status FROM public.deal_files WHERE id='90000000-0000-0000-0000-000000000007')<>'Approved' THEN RAISE EXCEPTION 'Sole admin review failed'; END IF;
 BEGIN
  UPDATE public.deal_files SET review_status='Approved' WHERE id='90000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'Cross brokerage review allowed';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Review not permitted' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
DO $$ BEGIN
 BEGIN
  UPDATE public.deal_files SET review_status='Approved' WHERE id='90000000-0000-0000-0000-000000000001';
  RAISE EXCEPTION 'Ordinary agent self approved';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Submitted files are locked pending review' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
UPDATE public.deal_files SET review_status='Approved' WHERE id='90000000-0000-0000-0000-000000000001';
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.rv_transaction_notifications WHERE recipient_id='00000000-0000-0000-0000-000000000007' AND message='Sale approved') THEN RAISE EXCEPTION 'Own approval notice absent'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.rv_transaction_notifications WHERE recipient_id='00000000-0000-0000-0000-000000000001' AND message='Sale approved') THEN RAISE EXCEPTION 'Normal agent notice absent'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.rv_transaction_notifications WHERE recipient_id='00000000-0000-0000-0000-000000000007' AND message='Changes requested: Correct one document') THEN RAISE EXCEPTION 'Correction notice absent'; END IF;
 IF EXISTS(SELECT 1 FROM public.transaction_reviewers WHERE agent_id=admin_id) THEN RAISE EXCEPTION 'Self link created'; END IF;
END $$;
-- Exercise the paired firm-sale notices against the same transaction.
DO $$ DECLARE d public.deal_files; BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id='90000000-0000-0000-0000-000000000007';
 PERFORM public.rv_tx_notice(d,'office','Sale submitted — Sold');
 PERFORM public.rv_tx_notice(d,'office','Firm sale submitted — verify subject removal');
 IF (SELECT count(*) FROM public.rv_transaction_notifications WHERE deal_id=d.id AND recipient_id=d.user_id AND message='Firm sale submitted — ready for Back Office review' AND created_at>=transaction_timestamp())<>1 THEN RAISE EXCEPTION 'Duplicate or missing live notification'; END IF;
END $$;
