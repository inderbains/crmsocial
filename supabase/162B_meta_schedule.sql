BEGIN;
CREATE TABLE IF NOT EXISTS public.rv_meta_schedule (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 asset_id uuid NOT NULL, asset_name text NOT NULL, asset_type text NOT NULL CHECK(asset_type IN ('facebook_page','instagram_account')),
 scheduled_at timestamptz NOT NULL, caption text NOT NULL, image text, content_hash text NOT NULL,
 status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','publishing','published','failed','uncertain','cancelled')),
 detail text, provider_id text, created_at timestamptz NOT NULL DEFAULT now(), claimed_at timestamptz, finished_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS rv162b_active_content ON public.rv_meta_schedule(owner_user_id,asset_id,content_hash) WHERE status IN ('scheduled','publishing');
CREATE INDEX IF NOT EXISTS rv162b_due ON public.rv_meta_schedule(scheduled_at) WHERE status='scheduled';
ALTER TABLE public.rv_meta_schedule ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS rv162b_read ON public.rv_meta_schedule;
CREATE POLICY rv162b_read ON public.rv_meta_schedule FOR SELECT TO authenticated USING(owner_user_id=(SELECT auth.uid()));
REVOKE ALL ON public.rv_meta_schedule FROM PUBLIC,anon,authenticated;
GRANT SELECT(id,owner_user_id,asset_name,asset_type,scheduled_at,caption,status,detail,provider_id,created_at,finished_at) ON public.rv_meta_schedule TO authenticated;
GRANT ALL ON public.rv_meta_schedule TO service_role;
CREATE OR REPLACE FUNCTION public.rv162b_claim_schedule() RETURNS SETOF public.rv_meta_schedule LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.rv_meta_schedule SET status='uncertain',detail='Worker interrupted. Check Meta before retrying.',image=NULL,finished_at=now() WHERE status='publishing' AND claimed_at<now()-interval '15 minutes';
 UPDATE public.rv_meta_schedule SET status='failed',detail='Scheduled time missed by more than 30 minutes; create a new schedule.',image=NULL,finished_at=now() WHERE status='scheduled' AND scheduled_at<now()-interval '30 minutes';
 RETURN QUERY UPDATE public.rv_meta_schedule q SET status='publishing',claimed_at=now() WHERE q.id IN (SELECT s.id FROM public.rv_meta_schedule s WHERE s.status='scheduled' AND s.scheduled_at<=now() ORDER BY s.scheduled_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING q.*;
END;$$;
REVOKE ALL ON FUNCTION public.rv162b_claim_schedule() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv162b_claim_schedule() TO service_role;
CREATE OR REPLACE FUNCTION public.rv162b_manage_schedule(p_id uuid,p_when timestamptz DEFAULT NULL) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RETURN false; END IF;
 IF p_when IS NULL THEN UPDATE public.rv_meta_schedule SET status='cancelled',image=NULL,finished_at=now() WHERE id=p_id AND owner_user_id=auth.uid() AND status='scheduled';
 ELSE IF p_when<now()+interval '1 minute' OR p_when>now()+interval '366 days' THEN RETURN false; END IF;
 UPDATE public.rv_meta_schedule SET scheduled_at=p_when WHERE id=p_id AND owner_user_id=auth.uid() AND status='scheduled'; END IF;
 RETURN FOUND;
END;$$;
REVOKE ALL ON FUNCTION public.rv162b_manage_schedule(uuid,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv162b_manage_schedule(uuid,timestamptz) TO authenticated;
COMMIT;
