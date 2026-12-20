-- Accounting upgrade: do not infer registration, invent fees or alter paid payouts.
-- Apply after 219 and payroll/EFT migration 029.
BEGIN;
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv220_gst_status text NOT NULL DEFAULT 'Unconfirmed'
 CHECK(rv220_gst_status IN ('Unconfirmed','Registered','Not registered'));
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv220_deal_fee numeric(12,2) NOT NULL DEFAULT 0 CHECK(rv220_deal_fee>=0);
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv220_deal_fee_gst_rate numeric(5,2) NOT NULL DEFAULT 5 CHECK(rv220_deal_fee_gst_rate BETWEEN 0 AND 100);
ALTER TABLE public.agent_deal_charges ADD COLUMN IF NOT EXISTS rv220_plan_fee boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS rv220_one_plan_fee ON public.agent_deal_charges(deal_id) WHERE rv220_plan_fee;

CREATE OR REPLACE FUNCTION public.rv220_calculate_allocation(p_deal uuid,p_reauthorize boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; a public.office_agents; gross numeric; tax numeric; fee public.agent_deal_charges;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(d.brokerage_id) OR d.kind<>'Sale' OR d.rv_deleted_at IS NOT NULL
 OR d.review_status NOT IN ('Submitted','Approved') OR d.rv_stage NOT IN ('Sold','Completed') THEN RAISE EXCEPTION 'Firm sale and brokerage admin required'; END IF;
 IF NOT p_reauthorize AND EXISTS(SELECT 1 FROM public.agent_payouts WHERE deal_id=d.id) THEN RAISE EXCEPTION 'Payout already authorized. Use the unpaid authorization adjustment.'; END IF;
 IF EXISTS(SELECT 1 FROM public.office_periods WHERE brokerage_id=d.brokerage_id AND locked AND period_end>=coalesce(d.rv_completed_date,d.completion_date)) THEN RAISE EXCEPTION 'Financial period is locked'; END IF;
 SELECT * INTO a FROM public.office_agents WHERE user_id=d.user_id AND brokerage_id=d.brokerage_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent profile not linked'; END IF;
 IF a.rv220_gst_status='Unconfirmed' THEN RAISE EXCEPTION 'Confirm the agent GST registration in Agent Management → Edit profile before calculating'; END IF;
 IF a.rv220_gst_status='Registered' AND (btrim(a.gst_number)='' OR a.commission_gst_rate<=0) THEN RAISE EXCEPTION 'Registered agent needs a confirmed GST number and positive applicable rate'; END IF;
 gross:=round((CASE WHEN d.representation='listing' THEN d.listing_commission ELSE d.selling_commission END)*a.agent_split/100,2);
 tax:=CASE WHEN a.rv220_gst_status='Registered' THEN round(gross*a.commission_gst_rate/100,2) ELSE 0 END;
 INSERT INTO public.agent_commission_allocations(deal_id,commission_before_gst,commission_gst,notes)
 VALUES(d.id,gross,tax,'Agent share '||a.agent_split||'%; GST status: '||a.rv220_gst_status)
 ON CONFLICT(deal_id) DO UPDATE SET commission_before_gst=EXCLUDED.commission_before_gst,commission_gst=EXCLUDED.commission_gst;
 -- Preserve an explicitly recorded fee and prevent adding another automatic one.
 SELECT * INTO fee FROM public.agent_deal_charges WHERE deal_id=d.id AND rv220_plan_fee FOR UPDATE;
 IF fee.id IS NOT NULL THEN
  IF a.rv220_deal_fee=0 THEN
   DELETE FROM public.agent_deal_charges WHERE id=fee.id;
  ELSE
   UPDATE public.agent_deal_charges SET amount=a.rv220_deal_fee,gst=round(a.rv220_deal_fee*a.rv220_deal_fee_gst_rate/100,2) WHERE id=fee.id;
  END IF;
 ELSIF a.rv220_deal_fee>0 AND NOT EXISTS(SELECT 1 FROM public.agent_deal_charges WHERE deal_id=d.id AND (category||' '||description) ~* '(deal|transaction)[ _-]*fee') THEN
  INSERT INTO public.agent_deal_charges(deal_id,category,description,amount,gst,rv220_plan_fee)
  VALUES(d.id,'Office fee','Deal fee — saved agent plan',a.rv220_deal_fee,round(a.rv220_deal_fee*a.rv220_deal_fee_gst_rate/100,2),true);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv220_calculate_allocation(uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.apply_agent_split(deal uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$ BEGIN PERFORM public.rv220_calculate_allocation(deal,false); END $$;
REVOKE ALL ON FUNCTION public.apply_agent_split(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_agent_split(uuid) TO authenticated;

-- Keep the original authorization procedure, including bill reservation and guards.
-- The wrapper recalculates current allocations/plan charges immediately before reserving.
DO $$ BEGIN
 IF to_regprocedure('public.rv220_legacy_authorize_payout(uuid,date)') IS NULL THEN
  ALTER FUNCTION public.authorize_agent_payout(uuid,date) RENAME TO rv220_legacy_authorize_payout;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv220_legacy_authorize_payout(uuid,date) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.authorize_agent_payout(deal uuid,through_month date) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(d.brokerage_id) OR d.kind<>'Sale' OR d.review_status<>'Approved' OR d.rv_stage<>'Completed'
 OR d.rv_funds_verified IS NOT TRUE OR d.rv_completion_letter IS NULL OR d.rv_completed_date IS NULL THEN
  RAISE EXCEPTION 'Approved legal completion and actual commission receipt required'; END IF;
 PERFORM public.rv220_calculate_allocation(deal,false);
 RETURN public.rv220_legacy_authorize_payout(deal,through_month);
END $$;
REVOKE ALL ON FUNCTION public.authorize_agent_payout(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authorize_agent_payout(uuid,date) TO authenticated;

-- Update the existing unpaid authorization in place, retaining cheque numbers,
-- reserved monthly bills and the prior authorization in the audit history.
CREATE OR REPLACE FUNCTION public.rv220_reauthorize_unpaid(p_payout uuid,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.agent_payouts; d public.deal_files; a public.agent_commission_allocations; plan public.office_agents; ded numeric;
BEGIN
 SELECT * INTO p FROM public.agent_payouts WHERE id=p_payout;
 IF NOT FOUND THEN RAISE EXCEPTION 'Payout unavailable'; END IF;
 SELECT * INTO d FROM public.deal_files WHERE id=p.deal_id FOR UPDATE;
 SELECT * INTO p FROM public.agent_payouts WHERE id=p_payout FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR p.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(p.brokerage_id) OR p.status<>'Authorized' OR p.ledger_id IS NOT NULL OR p.paid_date IS NOT NULL
 OR d.brokerage_id<>p.brokerage_id OR d.rv_stage<>'Completed' OR d.review_status<>'Approved' OR d.rv_funds_verified IS NOT TRUE
 OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 4 AND 500 THEN RAISE EXCEPTION 'Unpaid authorization, completed file and documented reason required'; END IF;
 IF EXISTS(SELECT 1 FROM public.office_cheques WHERE payout_id=p.id AND status<>'Voided')
 OR EXISTS(SELECT 1 FROM public.office_eft_instructions WHERE payout_id=p.id AND status<>'Cancelled') THEN RAISE EXCEPTION 'Void any prepared cheque and cancel any unsubmitted EFT instruction before recalculating. Issued payments cannot be changed.'; END IF;
 PERFORM public.rv220_calculate_allocation(d.id,true);
 SELECT * INTO a FROM public.agent_commission_allocations WHERE deal_id=d.id;
 SELECT * INTO plan FROM public.office_agents WHERE id=p.profile_id AND brokerage_id=p.brokerage_id AND user_id=d.user_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Agent profile no longer matches payout'; END IF;
 SELECT coalesce(sum(amount+gst),0) INTO ded FROM public.agent_deal_charges WHERE deal_id=d.id;
 IF a.commission_before_gst+a.commission_gst<ded THEN RAISE EXCEPTION 'Deductions exceed commission'; END IF;
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values)
 VALUES(d.id,auth.uid(),'Unpaid commission reauthorized',jsonb_build_object('reason',btrim(p_reason),'prior_payout',to_jsonb(p)));
 DELETE FROM public.rv_commission_release_approvals WHERE payout_id=p.id;
 UPDATE public.agent_payouts SET gross=a.commission_before_gst,gst=a.commission_gst,deductions=ded,
 net=a.commission_before_gst+a.commission_gst-ded,authorized_by=auth.uid(),
 snapshot=jsonb_build_object('allocation',to_jsonb(a),'plan',to_jsonb(plan),
 'charges',(SELECT coalesce(jsonb_agg(c),'[]'::jsonb) FROM public.agent_deal_charges c WHERE c.deal_id=d.id),
 'monthly_bills','[]'::jsonb,'reserved_monthly_bills',coalesce(p.snapshot->'reserved_monthly_bills',p.snapshot->'monthly_bills','[]'::jsonb),'reauthorization_reason',btrim(p_reason))
 WHERE id=p.id;
END $$;
REVOKE ALL ON FUNCTION public.rv220_reauthorize_unpaid(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv220_reauthorize_unpaid(uuid,text) TO authenticated;
COMMIT;
