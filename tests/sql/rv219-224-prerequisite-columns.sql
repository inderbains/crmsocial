-- Only the later lifecycle columns used by these tests are mirrored here.
-- Their production schema is introduced in the earlier workflow/deposit migrations.
ALTER TABLE public.deal_files ADD COLUMN IF NOT EXISTS rv_deleted_at timestamptz,
 ADD COLUMN IF NOT EXISTS rv_post_firm_details_confirmed boolean NOT NULL DEFAULT false,
 ADD COLUMN IF NOT EXISTS rv105_receipt_ledger_id uuid REFERENCES public.office_ledger(id);
