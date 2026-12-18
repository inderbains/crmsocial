-- Extend the isolated membership fixture with production 088 price column and
-- the minimal dependencies of 175B. Production context/OTP is tested separately.
ALTER TABLE rv_platform_private.plans ADD COLUMN monthly_cents integer NOT NULL DEFAULT 4999;
ALTER TABLE rv_platform_private.plans ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE rv_platform_private.plans SET monthly_cents=6999 WHERE code='brokerage';
CREATE TABLE rv_platform_private.complimentary_access(user_id uuid,brokerage_id uuid,expires_on date);
CREATE FUNCTION public.rv_platform_management_context(p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.rv_platform_email_verified() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('owner',false,'banned',false,'brokerage_id',null,'plan_code','agent');
END $$;
