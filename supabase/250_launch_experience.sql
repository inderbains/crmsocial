-- RealVolt 250: additive launch experience. Apply to staging before production.
-- Requires 085, 205 and the existing transaction/document migrations.
BEGIN;

CREATE TABLE IF NOT EXISTS public.rv250_onboarding (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  reviewed_branding boolean NOT NULL DEFAULT false,
  reviewed_invites boolean NOT NULL DEFAULT false,
  dismissed boolean NOT NULL DEFAULT false
);
ALTER TABLE public.rv250_onboarding ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv250_onboarding FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.rv250_onboarding TO authenticated;
DROP POLICY IF EXISTS rv250_onboarding_own ON public.rv250_onboarding;
CREATE POLICY rv250_onboarding_own ON public.rv250_onboarding FOR ALL TO authenticated
  USING ((SELECT auth.uid())=user_id) WITH CHECK ((SELECT auth.uid())=user_id);

CREATE TABLE IF NOT EXISTS public.rv250_support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('Question','Bug','Feature request','Billing')),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 5 AND 120),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 3000),
  status text NOT NULL DEFAULT 'Open' CHECK (status IN ('Open','In progress','Resolved')),
  response text NOT NULL DEFAULT '' CHECK (char_length(response)<=3000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rv250_support_user_created ON public.rv250_support_tickets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS rv250_support_status_created ON public.rv250_support_tickets(status, created_at DESC);
ALTER TABLE public.rv250_support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv250_support_tickets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.rv250_support_tickets TO authenticated;
GRANT INSERT(user_id,category,subject,message) ON public.rv250_support_tickets TO authenticated;
GRANT UPDATE(status,response) ON public.rv250_support_tickets TO authenticated;
DROP POLICY IF EXISTS rv250_ticket_read ON public.rv250_support_tickets;
CREATE POLICY rv250_ticket_read ON public.rv250_support_tickets FOR SELECT TO authenticated
  USING (user_id=(SELECT auth.uid()) OR (SELECT public.rv_platform_email_verified()));
DROP POLICY IF EXISTS rv250_ticket_create ON public.rv250_support_tickets;
CREATE POLICY rv250_ticket_create ON public.rv250_support_tickets FOR INSERT TO authenticated
  WITH CHECK (user_id=(SELECT auth.uid()) AND status='Open' AND response='');
DROP POLICY IF EXISTS rv250_ticket_owner_update ON public.rv250_support_tickets;
CREATE POLICY rv250_ticket_owner_update ON public.rv250_support_tickets FOR UPDATE TO authenticated
  USING ((SELECT public.rv_platform_email_verified()))
  WITH CHECK ((SELECT public.rv_platform_email_verified()));
CREATE OR REPLACE FUNCTION public.rv250_ticket_timestamp() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN NEW.updated_at=now(); RETURN NEW; END;
$$;
REVOKE ALL ON FUNCTION public.rv250_ticket_timestamp() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv250_ticket_timestamp ON public.rv250_support_tickets;
CREATE TRIGGER rv250_ticket_timestamp BEFORE UPDATE ON public.rv250_support_tickets
FOR EACH ROW EXECUTE FUNCTION public.rv250_ticket_timestamp();

-- Live, account-private deadline calculation; no records or CRM stages are modified.
CREATE OR REPLACE FUNCTION public.rv250_deal_reminders()
RETURNS TABLE(deal_id uuid,address text,milestone text,due_on date,missing_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  WITH own_deals AS (
    SELECT d.* FROM public.deal_files d
    WHERE d.user_id=(SELECT auth.uid()) AND d.rv_deleted_at IS NULL
     AND d.kind='Sale' AND (d.rv_stage IN ('Accepted offer','Sold','Completed')
       OR (d.rv_stage='Archived' AND d.possession_date >= (now() AT TIME ZONE 'America/Vancouver')::date))
  ), dates AS (
    SELECT d.id,d.address, v.milestone,v.due_on,0::bigint AS missing_count
    FROM own_deals d CROSS JOIN LATERAL (VALUES
      ('Deposit due'::text,CASE WHEN d.rv_stage IN ('Accepted offer','Sold') AND d.rv105_received_on IS NULL THEN d.deposit_due_date END),
      ('Subject removal',CASE WHEN d.rv_stage='Accepted offer' AND NOT coalesce(d.rv215_direct_entry,false) THEN d.subject_date END),
      ('Completion',CASE WHEN d.rv_stage='Sold' THEN d.completion_date END),
      ('Possession',CASE WHEN d.rv_stage IN ('Sold','Completed','Archived') THEN d.possession_date END)
    ) v(milestone,due_on) WHERE v.due_on IS NOT NULL
  ), missing AS (
    SELECT d.id,d.address,'Missing required documents'::text,
      NULL::date,count(*)::bigint
    FROM own_deals d JOIN public.deal_requirements r ON r.deal_id=d.id
    WHERE d.rv_stage IN ('Accepted offer','Sold')
      AND r.rv_required IS TRUE AND r.rv_waived IS NOT TRUE AND r.document_id IS NULL
      AND (r.rv_phase='offer' OR (r.rv_phase='firm' AND (d.rv_stage='Sold' OR coalesce(d.rv215_direct_entry,false))))
    GROUP BY d.id,d.address
  )
  SELECT * FROM (SELECT * FROM dates UNION ALL SELECT * FROM missing) x
  ORDER BY x.due_on NULLS FIRST, x.id, x.milestone;
$$;
REVOKE ALL ON FUNCTION public.rv250_deal_reminders() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv250_deal_reminders() TO authenticated;

-- Keep the privileged aggregate implementation in the existing non-exposed owner schema.
CREATE OR REPLACE FUNCTION rv_platform_private.rv250_launch_metrics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.rv_platform_email_verified() IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501';
  END IF;
  RETURN jsonb_build_object(
    'observed_at',now(),
    'active_trials',(SELECT count(*) FROM rv_registration_private.trial_requests WHERE started_at IS NOT NULL AND ends_at>now()),
    'ended_trials',(SELECT count(*) FROM rv_registration_private.trial_requests WHERE started_at IS NOT NULL AND ends_at<=now()),
    'plan_assignments',(SELECT count(*) FROM rv_platform_private.plan_assignments),
    'open_tickets',(SELECT count(*) FROM public.rv250_support_tickets WHERE status<>'Resolved'),
    'open_bug_reports',(SELECT count(*) FROM public.rv250_support_tickets WHERE category='Bug' AND status<>'Resolved'),
    'test_billing_events',(SELECT count(*) FROM rv_platform_private.saas_test_events)
  );
END $$;
REVOKE ALL ON FUNCTION rv_platform_private.rv250_launch_metrics() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.rv250_launch_metrics() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR public.rv_platform_email_verified() IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Verified platform owner required' USING ERRCODE='42501';
 END IF;
 RETURN rv_platform_private.rv250_launch_metrics();
END $$;
REVOKE ALL ON FUNCTION public.rv250_launch_metrics() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv250_launch_metrics() TO authenticated;
COMMIT;
