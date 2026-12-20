-- Enforce the same prerequisite for all commission-cheque preparation paths.
CREATE OR REPLACE FUNCTION public.rv224_cheque_prepare_gate()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.agent_payouts; gate jsonb;
BEGIN
 IF NEW.payout_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO p FROM public.agent_payouts WHERE id=NEW.payout_id FOR UPDATE;
 IF NOT FOUND OR p.brokerage_id<>NEW.brokerage_id OR p.deal_id<>NEW.deal_id
    OR p.status<>'Authorized' OR p.net<>NEW.amount
    OR NOT public.is_brokerage_admin(p.brokerage_id) THEN
   RAISE EXCEPTION 'An authorized matching commission payout is required';
 END IF;
 gate:=public.rv_release_gate_status(p.id);
 IF NOT coalesce((gate->>'ready_for_review')::boolean,false) THEN
   RAISE EXCEPTION 'Verify required documents, legal completion and received funds before preparing the commission cheque';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv224_cheque_prepare_gate() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv224_cheque_prepare_gate ON public.office_cheques;
CREATE TRIGGER rv224_cheque_prepare_gate BEFORE INSERT ON public.office_cheques
FOR EACH ROW EXECUTE FUNCTION public.rv224_cheque_prepare_gate();
