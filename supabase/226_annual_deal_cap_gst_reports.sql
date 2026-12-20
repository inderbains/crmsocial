-- 226: Annual calendar-year deal fee cap and finalized commission/GST report.
-- Existing negotiated plan fees and all paid statements remain untouched.
BEGIN;
ALTER TABLE public.office_agents ADD COLUMN IF NOT EXISTS rv226_annual_deal_cap numeric(12,2) NOT NULL DEFAULT 10000
 CHECK(rv226_annual_deal_cap BETWEEN 0 AND 10000);

CREATE OR REPLACE FUNCTION public.rv226_is_deal_fee(c jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT coalesce(c->>'rv220_plan_fee','false')='true'
 OR (coalesce(c->>'category','')||' '||coalesce(c->>'description','')) ~* '(deal|transaction)[ _-]*fee'
$$;
REVOKE ALL ON FUNCTION public.rv226_is_deal_fee(jsonb) FROM PUBLIC,anon,authenticated;

-- Authorized statements reserve the cap; paid statements consume it. Count before GST;
-- use immutable snapshots, and only fall back to historical charge rows when absent.
CREATE OR REPLACE FUNCTION public.rv226_used_deal_cap(p_profile uuid,p_exclude uuid,p_day date) RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(sum(
  CASE WHEN jsonb_typeof(p.snapshot->'charges')='array' THEN
   (SELECT coalesce(sum((c->>'amount')::numeric),0) FROM jsonb_array_elements(p.snapshot->'charges') c WHERE public.rv226_is_deal_fee(c))
  ELSE (SELECT coalesce(sum(c.amount),0) FROM public.agent_deal_charges c WHERE c.deal_id=p.deal_id AND public.rv226_is_deal_fee(to_jsonb(c))) END
 ),0)
 FROM public.agent_payouts p JOIN public.deal_files d ON d.id=p.deal_id
 WHERE p.profile_id=p_profile AND p.deal_id IS DISTINCT FROM p_exclude
 AND p.status IN ('Authorized','Paid')
 AND coalesce(d.rv_completed_date,d.completion_date)>=date_trunc('year',p_day)::date
 AND coalesce(d.rv_completed_date,d.completion_date)<(date_trunc('year',p_day)+interval '1 year')::date
$$;
REVOKE ALL ON FUNCTION public.rv226_used_deal_cap(uuid,uuid,date) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rv220_calculate_allocation(p_deal uuid,p_reauthorize boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; a public.office_agents; gross numeric; tax numeric; fee public.agent_deal_charges; cap_day date; used numeric; manual_fee numeric; allowed_fee numeric;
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
 IF a.rv220_gst_status='Registered' AND (btrim(coalesce(a.gst_number,''))='' OR a.commission_gst_rate<>5) THEN RAISE EXCEPTION 'Registered agent needs a confirmed GST number and 5%% rate'; END IF;
 gross:=round((CASE WHEN d.representation='listing' THEN d.listing_commission ELSE d.selling_commission END)*a.agent_split/100,2);
 tax:=CASE WHEN a.rv220_gst_status='Registered' THEN round(gross*a.commission_gst_rate/100,2) ELSE 0 END;
 INSERT INTO public.agent_commission_allocations(deal_id,commission_before_gst,commission_gst,notes)
 VALUES(d.id,gross,tax,'Agent share '||a.agent_split||'%; GST status: '||a.rv220_gst_status)
 ON CONFLICT(deal_id) DO UPDATE SET commission_before_gst=EXCLUDED.commission_before_gst,commission_gst=EXCLUDED.commission_gst;
 -- Calendar year is determined by actual completion (planned date for previews).
 -- Agent row is already locked, serializing simultaneous authorizations for that agent.
 cap_day:=coalesce(d.rv_completed_date,d.completion_date);
 IF cap_day IS NULL THEN RAISE EXCEPTION 'Enter the completion date before calculating deal fees'; END IF;
 used:=public.rv226_used_deal_cap(a.id,d.id,cap_day);
 SELECT coalesce(sum(c.amount),0) INTO manual_fee FROM public.agent_deal_charges c
 WHERE c.deal_id=d.id AND NOT c.rv220_plan_fee AND public.rv226_is_deal_fee(to_jsonb(c));
 IF EXISTS(SELECT 1 FROM public.agent_deal_charges c WHERE c.deal_id=d.id AND NOT c.rv220_plan_fee AND public.rv226_is_deal_fee(to_jsonb(c)) AND c.gst<>round(c.amount*0.05,2)) THEN
  RAISE EXCEPTION 'Check GST on the manually entered deal fee (5%%) before authorizing';
 END IF;
 IF manual_fee>greatest(0,a.rv226_annual_deal_cap-used) THEN
  RAISE EXCEPTION 'Manual deal fee exceeds remaining annual cap. Adjust the unpaid fee before authorizing';
 END IF;
 allowed_fee:=CASE WHEN manual_fee>0 THEN 0 ELSE least(a.rv220_deal_fee,greatest(0,a.rv226_annual_deal_cap-used)) END;
 SELECT * INTO fee FROM public.agent_deal_charges WHERE deal_id=d.id AND rv220_plan_fee FOR UPDATE;
 IF fee.id IS NOT NULL THEN
  IF allowed_fee=0 THEN DELETE FROM public.agent_deal_charges WHERE id=fee.id;
  ELSE UPDATE public.agent_deal_charges SET amount=allowed_fee,gst=round(allowed_fee*0.05,2) WHERE id=fee.id; END IF;
 ELSIF allowed_fee>0 THEN
  INSERT INTO public.agent_deal_charges(deal_id,category,description,amount,gst,rv220_plan_fee)
  VALUES(d.id,'Office fee','Deal fee — saved agent plan',allowed_fee,round(allowed_fee*0.05,2),true);
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv220_calculate_allocation(uuid,boolean) FROM PUBLIC,anon,authenticated;

-- Stable paid statements, without granting agents visibility into the bank ledger or other agents.
CREATE OR REPLACE FUNCTION public.rv226_paid_commission_report(p_from date,p_to date,p_profile uuid DEFAULT NULL,p_office boolean DEFAULT false)
RETURNS TABLE(payout_id uuid,deal_id uuid,profile_id uuid,agent_name text,property text,transaction_number text,
 completion_day date,paid_date date,payment_reference text,ledger_reference text,
 gross numeric,gst numeric,deductions numeric,net numeric,snapshot jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR p_from IS NULL OR p_to IS NULL OR p_from>p_to OR p_to>(now() at time zone 'America/Vancouver')::date THEN
  RAISE EXCEPTION 'Sign in and select a valid reporting period';
 END IF;
 RETURN QUERY SELECT p.id,p.deal_id,p.profile_id,coalesce(nullif(p.snapshot->'plan'->>'full_name',''),a.full_name),
 d.address,d.transaction_number::text,d.rv_completed_date,p.paid_date,coalesce(p.payment_reference,''),
 'LED-'||replace(l.id::text,'-',''),p.gross,p.gst,p.deductions,p.net,p.snapshot
 FROM public.agent_payouts p
 JOIN public.office_agents a ON a.id=p.profile_id AND a.brokerage_id=p.brokerage_id
 JOIN public.deal_files d ON d.id=p.deal_id AND d.brokerage_id=p.brokerage_id
 JOIN public.office_ledger l ON l.id=p.ledger_id AND l.brokerage_id=p.brokerage_id AND l.deal_id=p.deal_id AND l.amount=-p.net
 WHERE p.status='Paid' AND p.paid_date BETWEEN p_from AND p_to
 AND (p_profile IS NULL OR p.profile_id=p_profile)
 AND ((NOT p_office AND a.user_id=auth.uid()) OR (p_office AND p.brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(p.brokerage_id)))
 AND NOT EXISTS(SELECT 1 FROM public.office_ledger reversal WHERE reversal.reverses_id=l.id AND reversal.entry_date<=p_to)
 ORDER BY p.paid_date,p.id;
END $$;
REVOKE ALL ON FUNCTION public.rv226_paid_commission_report(date,date,uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv226_paid_commission_report(date,date,uuid,boolean) TO authenticated;
COMMIT;
SELECT 'PASS - annual deal cap and finalized GST reports installed' AS result;
