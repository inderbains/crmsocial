BEGIN;
ALTER TABLE public.meta_ad_plans ADD COLUMN IF NOT EXISTS rv258_settings jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE TABLE IF NOT EXISTS public.rv258_meta_submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 plan_id uuid NOT NULL UNIQUE,
 asset_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'creating' CHECK (state IN ('creating','paused','uncertain')),
 snapshot jsonb NOT NULL,
 campaign_id text, adset_id text, creative_id text, ad_id text,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv258_meta_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv258_meta_submissions FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.rv258_meta_submissions TO service_role;
CREATE INDEX IF NOT EXISTS rv258_meta_submissions_owner_idx ON public.rv258_meta_submissions(owner_user_id,created_at DESC);
COMMIT;
