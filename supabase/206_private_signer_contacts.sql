-- SignVolt's reusable contacts belong to one authenticated profile, never a brokerage.
BEGIN;
CREATE TABLE IF NOT EXISTS public.rv_signer_contacts (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND length(email) <= 254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  name text NOT NULL CHECK (name = btrim(name) AND length(name) BETWEEN 1 AND 150),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, email)
);
ALTER TABLE public.rv_signer_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv_signer_contacts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv_signer_contacts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rv_signer_contacts TO authenticated;
DROP POLICY IF EXISTS rv206_private_contacts ON public.rv_signer_contacts;
CREATE POLICY rv206_private_contacts ON public.rv_signer_contacts
  FOR ALL TO authenticated USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
-- Keep the owner boundary even if a future permissive brokerage policy is introduced.
DROP POLICY IF EXISTS rv206_contact_owner_boundary ON public.rv_signer_contacts;
CREATE POLICY rv206_contact_owner_boundary ON public.rv_signer_contacts AS RESTRICTIVE
  FOR ALL TO authenticated, anon USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));
COMMIT;
