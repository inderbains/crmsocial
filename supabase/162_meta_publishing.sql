BEGIN;
CREATE TABLE IF NOT EXISTS public.rv_meta_publish_history (
 id uuid primary key default gen_random_uuid(), owner_user_id uuid not null references auth.users(id) on delete cascade,
 asset_type text not null check(asset_type in ('facebook_page','instagram_account')), meta_asset_id text not null,
 asset_name text not null, content_hash text not null, caption text not null,
 status text not null default 'pending' check(status in ('pending','published','failed','uncertain')),
 provider_id text, detail text, created_at timestamptz not null default now(),
 unique(owner_user_id,asset_type,meta_asset_id,content_hash)
);
ALTER TABLE public.rv_meta_publish_history ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rv162_own_history ON public.rv_meta_publish_history;
CREATE POLICY rv162_own_history ON public.rv_meta_publish_history FOR SELECT TO authenticated USING(owner_user_id=(select auth.uid()));
REVOKE ALL ON public.rv_meta_publish_history FROM public,anon,authenticated;
GRANT SELECT ON public.rv_meta_publish_history TO authenticated;
GRANT ALL ON public.rv_meta_publish_history TO service_role;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES('rv162-publish','rv162-publish',false,5242880,ARRAY['image/jpeg']) ON CONFLICT(id) DO NOTHING;
-- No client access policies; server uploads, signs and removes its own temporary object.
COMMIT;
