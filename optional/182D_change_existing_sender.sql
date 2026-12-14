-- ONLY if original 182D migration already committed. Run once as postgres.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$
DECLARE changed integer;
BEGIN
 UPDATE public.rv_managed_sender_identities SET email='info@realvolt.ca', display_name='RealVolt'
 WHERE email='real2volt@realvolt.ca' AND user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid AND brokerage_id IS NULL AND active;
 GET DIAGNOSTICS changed = ROW_COUNT;
 IF changed<>1 THEN RAISE EXCEPTION 'Expected one existing pilot sender; no changes committed'; END IF;
END $$;
COMMIT;
SELECT 'PASS - pilot sender updated' AS result, 'info@realvolt.ca' AS test_sender;
