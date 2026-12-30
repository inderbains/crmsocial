-- RealVolt 252: persistent per-account onboarding reminder and completion.
-- Existing ownership RLS and grants from 250 remain unchanged.
BEGIN;
ALTER TABLE public.rv250_onboarding
  ADD COLUMN IF NOT EXISTS remind_after timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;
COMMIT;
