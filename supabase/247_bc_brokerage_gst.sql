-- RealVolt 247: standard BC GST on new or edited taxable brokerage transactions.
-- No backfill. Historical payouts, fee snapshots, and reconciled ledgers stay unchanged.
-- These are validation triggers; existing RLS, review and financial locks remain in force.
BEGIN;

CREATE OR REPLACE FUNCTION public.rv247_validate_sale_gst()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.kind IS DISTINCT FROM 'Sale' THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
    IF ROW(NEW.gst_rate,NEW.listing_commission,NEW.selling_commission)
       IS NOT DISTINCT FROM ROW(OLD.gst_rate,OLD.listing_commission,OLD.selling_commission)
    THEN RETURN NEW; END IF;
  END IF;
  IF NEW.gst_rate IS DISTINCT FROM 5::numeric THEN
    RAISE EXCEPTION 'BC sale commission requires 5%% GST. Review the commission details';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.rv247_validate_office_fee_gst()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF ROW(NEW.category,NEW.description,NEW.amount,NEW.gst,NEW.rv220_plan_fee)
       IS NOT DISTINCT FROM ROW(OLD.category,OLD.description,OLD.amount,OLD.gst,OLD.rv220_plan_fee)
    THEN RETURN NEW; END IF;
  END IF;
  IF (NEW.category='Office fee' OR NEW.rv220_plan_fee
      OR (coalesce(NEW.category,'')||' '||coalesce(NEW.description,'')) ~* '(deal|transaction)[ _-]*fee')
     AND NEW.gst IS DISTINCT FROM round(NEW.amount*0.05,2) THEN
    RAISE EXCEPTION 'Taxable brokerage fees require 5%% GST. Calculate GST before saving';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.rv247_validate_monthly_gst()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF TG_TABLE_NAME='office_agents' THEN
    IF TG_OP='UPDATE' THEN
      IF ROW(NEW.fee_gst_rate,NEW.monthly_office_fee,NEW.monthly_software_fee,NEW.monthly_board_fee)
        IS NOT DISTINCT FROM ROW(OLD.fee_gst_rate,OLD.monthly_office_fee,OLD.monthly_software_fee,OLD.monthly_board_fee)
      THEN RETURN NEW; END IF;
    END IF;
    IF NEW.fee_gst_rate IS DISTINCT FROM 5::numeric THEN
      RAISE EXCEPTION 'BC brokerage monthly fees require 5%% GST';
    END IF;
  ELSE
    IF TG_OP='UPDATE' THEN
      IF ROW(NEW.category,NEW.amount,NEW.gst) IS NOT DISTINCT FROM ROW(OLD.category,OLD.amount,OLD.gst)
      THEN RETURN NEW; END IF;
    END IF;
    IF NEW.gst IS DISTINCT FROM round(NEW.amount*0.05,2) THEN
      RAISE EXCEPTION 'BC brokerage monthly fee charges require 5%% GST';
    END IF;
  END IF;
  RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION public.rv247_validate_sale_gst() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.rv247_validate_office_fee_gst() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.rv247_validate_monthly_gst() FROM PUBLIC,anon,authenticated;

DROP TRIGGER IF EXISTS rv247_sale_gst ON public.deal_files;
CREATE TRIGGER rv247_sale_gst BEFORE INSERT OR UPDATE OF gst_rate,listing_commission,selling_commission
ON public.deal_files FOR EACH ROW EXECUTE FUNCTION public.rv247_validate_sale_gst();

DROP TRIGGER IF EXISTS rv247_office_fee_gst ON public.agent_deal_charges;
CREATE TRIGGER rv247_office_fee_gst BEFORE INSERT OR UPDATE OF category,description,amount,gst,rv220_plan_fee
ON public.agent_deal_charges FOR EACH ROW EXECUTE FUNCTION public.rv247_validate_office_fee_gst();

DROP TRIGGER IF EXISTS rv247_monthly_plan_gst ON public.office_agents;
CREATE TRIGGER rv247_monthly_plan_gst BEFORE INSERT OR UPDATE OF fee_gst_rate,monthly_office_fee,monthly_software_fee,monthly_board_fee
ON public.office_agents FOR EACH ROW EXECUTE FUNCTION public.rv247_validate_monthly_gst();

DROP TRIGGER IF EXISTS rv247_monthly_bill_gst ON public.agent_monthly_bills;
CREATE TRIGGER rv247_monthly_bill_gst BEFORE INSERT OR UPDATE OF category,amount,gst
ON public.agent_monthly_bills FOR EACH ROW EXECUTE FUNCTION public.rv247_validate_monthly_gst();
COMMIT;
