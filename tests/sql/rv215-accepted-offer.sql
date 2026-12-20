-- Run only against the rv215 isolated fixture after applying migration 215.
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','21500000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.deal_files)<>2 THEN RAISE EXCEPTION 'Assigned reviewer should see approved listing and complete offer only'; END IF;
 IF (SELECT display_status FROM public.rv_tx_summary WHERE id='21520000-0000-4000-8000-000000000001')<>'Accepted offer' THEN RAISE EXCEPTION 'Brokerage listing status not updated'; END IF;
 IF (SELECT count(*) FROM public.rv_transaction_notifications)<>1 THEN RAISE EXCEPTION 'Existing notification not visible or duplicated'; END IF;
 IF (SELECT count(*) FROM public.deal_documents)<>4 THEN RAISE EXCEPTION 'Shared documents only'; END IF;
 IF (SELECT review_status FROM public.deal_files WHERE id='21520000-0000-4000-8000-000000000002')<>'Draft' THEN RAISE EXCEPTION 'Unexpected early compliance approval'; END IF;
 UPDATE public.deal_files SET review_status='Approved' WHERE id='21520000-0000-4000-8000-000000000002';
 IF FOUND THEN RAISE EXCEPTION 'Informational offer must not grant reviewer write access'; END IF;
 DELETE FROM public.deal_files WHERE id='21520000-0000-4000-8000-000000000002';
 IF FOUND THEN RAISE EXCEPTION 'Informational offer must not grant reviewer delete access'; END IF;
 IF has_function_privilege('authenticated','public.rv215_share_completed_offer(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Client can publish arbitrary offer'; END IF;
 IF has_table_privilege('authenticated','public.rv215_shared_offers','INSERT') THEN RAISE EXCEPTION 'Client can forge marker'; END IF;
 UPDATE public.rv_transaction_notifications SET read_at=now() WHERE deal_id='21520000-0000-4000-8000-000000000002';
 IF NOT FOUND THEN RAISE EXCEPTION 'Cannot dismiss notification'; END IF;
END $$;
-- Same-brokerage unassigned admin, other brokerage admin, ordinary agent.
DO $$ DECLARE u uuid; BEGIN
 FOR u IN SELECT unnest(ARRAY['21500000-0000-4000-8000-000000000003'::uuid,'21500000-0000-4000-8000-000000000004'::uuid,'21500000-0000-4000-8000-000000000005'::uuid]) LOOP
  PERFORM set_config('request.jwt.claim.sub',u::text,false);
  IF EXISTS(SELECT 1 FROM public.deal_files) OR EXISTS(SELECT 1 FROM public.rv_transaction_notifications)
     OR EXISTS(SELECT 1 FROM public.deal_documents) OR public.rv215_shared_offer_visible('21520000-0000-4000-8000-000000000002')
  THEN RAISE EXCEPTION 'Cross-account exposure: %',u; END IF;
 END LOOP;
END $$;
SELECT set_config('request.jwt.claim.sub','21500000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.deal_files)<>5 THEN RAISE EXCEPTION 'Owner access lost'; END IF;
END $$;
RESET ROLE;
-- Linking the last actual document publishes once, preserving Draft for the no-approval workflow.
UPDATE public.deal_requirements SET document_id=id WHERE deal_id='21520000-0000-4000-8000-000000000003' AND label='Commission disclosure';
UPDATE public.deal_requirements SET document_id=id WHERE deal_id='21520000-0000-4000-8000-000000000003' AND label='Commission disclosure';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','21500000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.deal_files)<>3 THEN RAISE EXCEPTION 'New complete offer not visible'; END IF;
 IF (SELECT count(*) FROM public.rv_transaction_notifications WHERE deal_id='21520000-0000-4000-8000-000000000003')<>1 THEN RAISE EXCEPTION 'Missing or duplicate new notification'; END IF;
 IF EXISTS(SELECT 1 FROM public.deal_files WHERE id='21520000-0000-4000-8000-000000000005') THEN RAISE EXCEPTION 'Missing storage was ignored'; END IF;
END $$;
RESET ROLE;
-- Collapse restores the original listing and keeps previously communicated offer history.
UPDATE public.deal_files SET rv_stage='Collapsed' WHERE id='21520000-0000-4000-8000-000000000002';
SET ROLE authenticated;
DO $$ BEGIN
 IF (SELECT display_status FROM public.rv_tx_summary WHERE id='21520000-0000-4000-8000-000000000001')<>'Active' THEN RAISE EXCEPTION 'Collapsed offer did not restore listing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.deal_files WHERE id='21520000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Previously shared history lost'; END IF;
END $$;
RESET ROLE;
-- Unconditional sale entered directly remains private until ordinary firm submission.
INSERT INTO public.deal_files(id,user_id,brokerage_id,kind,review_status,rv_stage,rv215_direct_entry) VALUES
 ('21520000-0000-4000-8000-000000000006','21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','Sale','Draft','Accepted offer',true);
INSERT INTO public.deal_requirements(deal_id,label) SELECT '21520000-0000-4000-8000-000000000006',label
 FROM public.deal_requirements WHERE deal_id='21520000-0000-4000-8000-000000000002';
INSERT INTO public.deal_documents(id,deal_id,path) SELECT id,deal_id,'21500000-0000-4000-8000-000000000001/'||deal_id::text||'/offer/'||id::text||'.pdf'
 FROM public.deal_requirements WHERE deal_id='21520000-0000-4000-8000-000000000006';
INSERT INTO storage.objects SELECT 'transaction-files',path FROM public.deal_documents WHERE deal_id='21520000-0000-4000-8000-000000000006';
UPDATE public.deal_requirements SET document_id=id WHERE deal_id='21520000-0000-4000-8000-000000000006';
SET ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.deal_files WHERE id='21520000-0000-4000-8000-000000000006') THEN RAISE EXCEPTION 'Direct sold draft exposed as accepted offer'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv_transaction_notifications WHERE deal_id='21520000-0000-4000-8000-000000000006') THEN RAISE EXCEPTION 'Direct sold emitted accepted offer notice'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','21500000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 BEGIN
  UPDATE public.deal_files SET rv215_direct_entry=false WHERE id='21520000-0000-4000-8000-000000000006';
  RAISE EXCEPTION 'Mode change should fail' USING ERRCODE='22000';
 EXCEPTION WHEN raise_exception THEN NULL;
 END;
END $$;
RESET ROLE;
UPDATE public.deal_files SET rv_stage='Sold',review_status='Submitted' WHERE id='21520000-0000-4000-8000-000000000006';
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','21500000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.deal_files WHERE id='21520000-0000-4000-8000-000000000006' AND review_status='Submitted') THEN RAISE EXCEPTION 'Firm submission visibility lost'; END IF;
END $$;
RESET ROLE;
