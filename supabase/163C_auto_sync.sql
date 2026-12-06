BEGIN;
CREATE TABLE IF NOT EXISTS public.rv163c_sync_state (
 page_id text PRIMARY KEY REFERENCES public.rv163_lead_routes(page_id) ON DELETE CASCADE,
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 last_success_at timestamptz, last_attempt_at timestamptz,
 next_due timestamptz NOT NULL DEFAULT now(), lease_until timestamptz, lease_id uuid,
 status text NOT NULL DEFAULT 'waiting', detail text NOT NULL DEFAULT '',
 checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.rv163c_sync_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv163c_sync_state FROM PUBLIC,anon,authenticated;
GRANT SELECT(page_id,owner_user_id,last_success_at,last_attempt_at,status,detail) ON public.rv163c_sync_state TO authenticated;
GRANT ALL ON public.rv163c_sync_state TO service_role;
DROP POLICY IF EXISTS rv163c_read ON public.rv163c_sync_state;
CREATE POLICY rv163c_read ON public.rv163c_sync_state FOR SELECT TO authenticated USING(owner_user_id=(SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.rv163c_claim() RETURNS SETOF public.rv163c_sync_state LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.rv163c_sync_state(page_id,owner_user_id) SELECT page_id,owner_user_id FROM public.rv163_lead_routes WHERE enabled ON CONFLICT(page_id) DO NOTHING;
 RETURN QUERY WITH candidate AS (
 SELECT s.page_id FROM public.rv163c_sync_state s JOIN public.rv163_lead_routes r ON r.page_id=s.page_id AND r.owner_user_id=s.owner_user_id WHERE r.enabled AND s.next_due<=now() AND (s.lease_until IS NULL OR s.lease_until<now()) ORDER BY s.next_due,s.page_id LIMIT 1 FOR UPDATE OF s SKIP LOCKED
 ) UPDATE public.rv163c_sync_state s SET lease_id=gen_random_uuid(),lease_until=now()+interval '4 minutes',last_attempt_at=now(),status='running' FROM candidate c WHERE s.page_id=c.page_id RETURNING s.*;
END $$;
REVOKE ALL ON FUNCTION public.rv163c_claim() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv163c_claim() TO service_role;
COMMIT;
