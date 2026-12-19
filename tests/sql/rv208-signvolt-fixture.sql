-- Disposable CI only: supply the minimal storage and transaction tables used by actual 012_signvolt.sql.
CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
CREATE TABLE IF NOT EXISTS storage.objects(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),bucket_id text,name text);
CREATE TABLE IF NOT EXISTS public.deal_files(id uuid PRIMARY KEY,user_id uuid,brokerage_id uuid);
CREATE OR REPLACE FUNCTION public.current_brokerage() RETURNS uuid LANGUAGE sql STABLE AS $$
 SELECT brokerage_id FROM public.brokerage_members WHERE user_id=auth.uid()
$$;
