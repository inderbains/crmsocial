-- RV260: owner-authorized open self-service registration.
-- NULL capacity and infinite deadline remove the original test-only limits.
-- Keep the enabled switch, plan checks, verification, duplicate protection,
-- hourly throttling, invitation expiry, and per-account trial expiry intact.
BEGIN;
ALTER TABLE rv_registration_private.self_service_window
  ALTER COLUMN max_requests DROP NOT NULL;
COMMENT ON COLUMN rv_registration_private.self_service_window.max_requests IS
  'NULL means no lifetime registration cap; a non-NULL value preserves the bounded pilot check.';
COMMENT ON COLUMN rv_registration_private.self_service_window.closes_at IS
  'An infinite timestamp means registration stays open until explicitly disabled.';
UPDATE rv_registration_private.self_service_window
SET enabled=true, closes_at='infinity'::timestamptz, max_requests=NULL
WHERE singleton;
COMMIT;
