BEGIN;
CREATE TABLE IF NOT EXISTS public.rv167_lead_alerts (
 lead_id text PRIMARY KEY REFERENCES public.rv163_lead_receipts(lead_id) ON DELETE CASCADE,
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','accepted','failed','unknown','skipped')),
 created_at timestamptz NOT NULL DEFAULT now(), claimed_at timestamptz, finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS rv167_alert_queue ON public.rv167_lead_alerts(created_at) WHERE status='queued';
ALTER TABLE public.rv167_lead_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv167_lead_alerts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.rv167_lead_alerts TO authenticated;
GRANT ALL ON public.rv167_lead_alerts TO service_role;
DROP POLICY IF EXISTS rv167_owner_read ON public.rv167_lead_alerts;
CREATE POLICY rv167_owner_read ON public.rv167_lead_alerts FOR SELECT TO authenticated USING(owner_user_id=(SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.rv167_enqueue_alert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.rv167_lead_alerts(lead_id,owner_user_id) VALUES(NEW.lead_id,NEW.owner_user_id) ON CONFLICT(lead_id) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv167_enqueue_alert() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv167_new_meta_lead ON public.rv163_lead_receipts;
CREATE TRIGGER rv167_new_meta_lead AFTER INSERT ON public.rv163_lead_receipts FOR EACH ROW EXECUTE FUNCTION public.rv167_enqueue_alert();
CREATE OR REPLACE FUNCTION public.rv167_claim_alert() RETURNS SETOF public.rv167_lead_alerts LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 UPDATE public.rv167_lead_alerts SET status='unknown',finished_at=now() WHERE status='processing' AND claimed_at<now()-interval '15 minutes';
 UPDATE public.rv167_lead_alerts SET status='skipped',finished_at=now() WHERE status='queued' AND created_at<now()-interval '24 hours';
 RETURN QUERY UPDATE public.rv167_lead_alerts a SET status='processing',claimed_at=now() WHERE a.lead_id=(SELECT q.lead_id FROM public.rv167_lead_alerts q WHERE q.status='queued' ORDER BY q.created_at LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING a.*;
END $$;
REVOKE ALL ON FUNCTION public.rv167_claim_alert() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv167_claim_alert() TO service_role;
COMMIT;
