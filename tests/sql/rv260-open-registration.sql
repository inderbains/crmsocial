-- CI only: use rolled-back reservations, never actual email delivery.
BEGIN;
DO $test$
DECLARE a jsonb; i integer;
BEGIN
  ASSERT EXISTS (SELECT 1 FROM rv_registration_private.self_service_window
    WHERE singleton AND enabled AND closes_at='infinity'::timestamptz AND max_requests IS NULL);
  ASSERT NOT has_function_privilege('anon','public.rv205_reserve_registration(text,text,text,boolean,text,text,text,text)','EXECUTE');
  ASSERT NOT has_function_privilege('authenticated','public.rv205_reserve_registration(text,text,text,boolean,text,text,text,text)','EXECUTE');
  -- Simulate requests spread across hours to prove the old ten-account cap is gone.
  UPDATE rv_registration_private.self_service_requests SET last_attempt_at=now()-interval '2 hours';
  FOR i IN 1..11 LOOP
    a:=public.rv205_reserve_registration('rv260-'||i||'@example.test','agent','month',true,'QA Agent','6045550100','','');
    ASSERT a->>'state'='reserved', 'Lifetime cap unexpectedly blocked request';
    UPDATE rv_registration_private.self_service_requests SET last_attempt_at=now()-interval '2 hours' WHERE approval_id=(a->>'id')::uuid;
  END LOOP;
  a:=public.rv205_reserve_registration('rv260-office@example.test','brokerage','month',true,'QA Manager','6045550101','QA Office','');
  ASSERT a->>'state'='reserved';
  -- Existing email is not offered another trial.
  ASSERT public.rv205_reserve_registration('rv260-office@example.test','brokerage','month',true,'QA Manager','6045550101','QA Office','')->>'state'='existing';
  FOR i IN 1..4 LOOP
    a:=public.rv205_reserve_registration('rv260-rate-'||i||'@example.test','agent','month',true,'QA Agent','6045550100','','');
    ASSERT a->>'state'='reserved';
  END LOOP;
  ASSERT public.rv205_reserve_registration('rv260-throttled@example.test','agent','month',true,'QA Agent','6045550100','','')->>'state'='retry_later';
  UPDATE rv_registration_private.self_service_window SET enabled=false WHERE singleton;
  ASSERT public.rv205_reserve_registration('rv260-disabled@example.test','agent','month',true,'QA Agent','6045550100','','')->>'state'='closed';
END $test$;
ROLLBACK;
