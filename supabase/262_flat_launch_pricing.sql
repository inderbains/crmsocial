-- RV262: launch offer, CAD 19.99 monthly for an independent agent
-- or each billable brokerage seat. No payment activation or subscription edits.
BEGIN;
UPDATE rv_platform_private.plans SET monthly_cents=1999,updated_at=now()
WHERE code IN ('agent','brokerage') AND monthly_cents<>1999;
-- Existing annual free-month settings and registration snapshots are retained.
COMMIT;
