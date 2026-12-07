BEGIN;
CREATE TABLE IF NOT EXISTS public.rv169_campaign_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 asset_id uuid NOT NULL, request_key uuid NOT NULL, campaign_name text NOT NULL,
 objective text NOT NULL, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','created','uncertain')),
 provider_id text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_user_id,request_key)
);
ALTER TABLE public.rv169_campaign_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv169_campaign_attempts FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.rv169_campaign_attempts TO service_role;
COMMIT;
