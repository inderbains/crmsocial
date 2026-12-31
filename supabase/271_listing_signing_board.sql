BEGIN;
-- Server-owned identity routes for new listing kits. Private unsigned files remain
-- private: do not broaden any existing envelope, transaction or storage RLS policy.
CREATE TABLE IF NOT EXISTS public.rv271_listing_routes (
 envelope_id uuid NOT NULL REFERENCES public.sign_envelopes(id),
 recipient_id uuid NOT NULL REFERENCES public.sign_recipients(id),
 signer_user_id uuid NOT NULL REFERENCES auth.users(id),
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id),
 deal_id uuid NOT NULL REFERENCES public.deal_files(id),
 role text NOT NULL CHECK(role IN ('realtor','broker')),
 PRIMARY KEY(envelope_id,role), UNIQUE(recipient_id)
);
CREATE INDEX IF NOT EXISTS rv271_route_brokerage_idx ON public.rv271_listing_routes(brokerage_id,envelope_id);
CREATE INDEX IF NOT EXISTS rv271_route_signer_idx ON public.rv271_listing_routes(signer_user_id,envelope_id);
CREATE TABLE IF NOT EXISTS public.rv271_board_settings (
 brokerage_id uuid PRIMARY KEY REFERENCES public.brokerages(id),
 board_email text NOT NULL CHECK(length(board_email) BETWEEN 3 AND 254),
 updated_by uuid NOT NULL REFERENCES auth.users(id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.rv271_board_deliveries (
 envelope_id uuid PRIMARY KEY REFERENCES public.sign_envelopes(id),
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id),
 recipient text NOT NULL, final_sha256 text NOT NULL CHECK(final_sha256 ~ '^[0-9a-f]{64}$'),
 actor_id uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv271_listing_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv271_board_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv271_board_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv271_listing_routes,public.rv271_board_settings,public.rv271_board_deliveries FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.rv271_listing_routes,public.rv271_board_settings,public.rv271_board_deliveries TO service_role;
ALTER TABLE public.rv_signvolt_notifications DROP CONSTRAINT IF EXISTS rv_signvolt_notifications_event_type_check;
ALTER TABLE public.rv_signvolt_notifications ADD CONSTRAINT rv_signvolt_notifications_event_type_check CHECK(event_type IN ('opened','signed','completed','ready','board'));
-- Bind routes atomically with the existing revision-checked signing transition.
-- Only the authenticated edge's service role can invoke, and identities are
-- rechecked against the listing, membership, verified account and assigned admin.
CREATE OR REPLACE FUNCTION public.rv271_begin_listing_send(
 envelope uuid, source_hash text, prepared_file text, prepared_hash text, from_email text,
 signers jsonb, expected_revision integer, p_owner uuid, p_copy text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.sign_envelopes; d public.deal_files; r jsonb; role_name text; signer uuid; reviewer uuid; admin_count integer;
BEGIN
 SELECT * INTO e FROM public.sign_envelopes WHERE id=envelope FOR UPDATE;
 IF NOT FOUND OR e.status<>'Draft' OR e.revision<>expected_revision OR e.user_id<>p_owner OR NOT e.sequential THEN RETURN false; END IF;
 SELECT * INTO d FROM public.deal_files WHERE id=e.deal_id AND user_id=p_owner AND brokerage_id=e.brokerage_id AND kind='Listing' AND rv_deleted_at IS NULL;
 IF NOT FOUND OR e.brokerage_id IS NULL THEN RAISE EXCEPTION 'Listing unavailable'; END IF;
 SELECT reviewer_id INTO reviewer FROM public.office_agents WHERE user_id=p_owner AND brokerage_id=e.brokerage_id;
 IF reviewer IS NULL THEN
  SELECT count(*), (array_agg(m.user_id))[1] INTO admin_count,reviewer FROM public.brokerage_members m JOIN auth.users u ON u.id=m.user_id
  WHERE m.brokerage_id=e.brokerage_id AND m.role='admin' AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
  AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=m.user_id AND a.status='Inactive');
  IF admin_count<>1 THEN reviewer:=NULL;END IF;
 END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(signers) LOOP
  role_name:=r->>'internal_role'; IF role_name IS NULL AND r->>'internal_user_id' IS NULL THEN CONTINUE; END IF;
  signer:=(r->>'internal_user_id')::uuid;
  IF role_name IS NULL OR role_name NOT IN ('realtor','broker') OR signer IS NULL
   OR (role_name='realtor' AND signer<>p_owner) OR (role_name='broker' AND signer IS DISTINCT FROM reviewer)
   OR NOT EXISTS(SELECT 1 FROM public.brokerage_members m JOIN auth.users u ON u.id=m.user_id
    WHERE m.user_id=signer AND m.brokerage_id=e.brokerage_id AND (role_name<>'broker' OR m.role='admin')
     AND lower(u.email)=lower(r->>'email') AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
     AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=signer AND a.status='Inactive'))
   THEN RAISE EXCEPTION 'Invalid verified listing signing role'; END IF;
 END LOOP;
 IF NOT public.rv182m_sign_begin(envelope,source_hash,prepared_file,prepared_hash,from_email,signers,expected_revision,p_owner,p_copy) THEN RETURN false;END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(signers) WHERE value ? 'internal_role' LOOP
  INSERT INTO public.rv271_listing_routes(envelope_id,recipient_id,signer_user_id,brokerage_id,deal_id,role)
   VALUES(e.id,(r->>'id')::uuid,(r->>'internal_user_id')::uuid,e.brokerage_id,e.deal_id,r->>'internal_role');
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.rv271_begin_listing_send(uuid,text,text,text,text,jsonb,integer,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv271_begin_listing_send(uuid,text,text,text,text,jsonb,integer,uuid,text) TO service_role;
-- Atomic ready notice on the prior signature. No invitation email to internal
-- signers, and no token or private PDF URL is ever stored in the notification.
CREATE OR REPLACE FUNCTION public.rv271_next_listing_signer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.rv_signvolt_notifications(user_id,envelope_id,signer_id,event_key,event_type,title,signer_name)
 SELECT l.signer_user_id,e.id,r.id,'ready:'||r.id,'ready',e.title,r.name
 FROM public.sign_envelopes e JOIN public.sign_recipients r ON r.envelope_id=e.id
 JOIN public.rv271_listing_routes l ON l.recipient_id=r.id AND l.envelope_id=e.id
 JOIN public.brokerage_members m ON m.user_id=l.signer_user_id AND m.brokerage_id=l.brokerage_id
 WHERE e.id=NEW.envelope_id AND e.status='Sent' AND e.expires_at>now() AND r.status='Waiting'
 AND (l.role<>'broker' OR m.role='admin')
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=l.signer_user_id AND a.status='Inactive')
 AND NOT EXISTS(SELECT 1 FROM public.sign_recipients p WHERE p.envelope_id=e.id AND p.signing_order<r.signing_order AND p.status<>'Signed')
 ON CONFLICT(event_key) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv271_next_listing_signer() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv271_next_listing_signer ON public.sign_recipients;
CREATE TRIGGER rv271_next_listing_signer AFTER UPDATE OF status ON public.sign_recipients FOR EACH ROW
 WHEN(OLD.status IS DISTINCT FROM NEW.status AND NEW.status='Signed') EXECUTE FUNCTION public.rv271_next_listing_signer();
CREATE OR REPLACE FUNCTION public.rv271_listing_board_ready()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.rv_signvolt_notifications(user_id,envelope_id,signer_id,event_key,event_type,title,signer_name)
 SELECT l.signer_user_id,NEW.id,l.recipient_id,'board:'||NEW.id,'board',NEW.title,NULL
 FROM public.rv271_listing_routes l JOIN public.brokerage_members m ON m.user_id=l.signer_user_id AND m.brokerage_id=l.brokerage_id AND m.role='admin'
 WHERE l.envelope_id=NEW.id AND l.role='broker' AND NEW.final_path IS NOT NULL AND NEW.final_sha256 IS NOT NULL
 AND EXISTS(SELECT 1 FROM public.rv271_listing_routes a WHERE a.envelope_id=NEW.id AND a.role='realtor')
 AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=l.signer_user_id AND a.status='Inactive')
 ON CONFLICT(event_key) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv271_listing_board_ready() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv271_listing_board_ready ON public.sign_envelopes;
CREATE TRIGGER rv271_listing_board_ready AFTER UPDATE OF status ON public.sign_envelopes FOR EACH ROW
 WHEN(OLD.status IS DISTINCT FROM NEW.status AND NEW.status='Completed') EXECUTE FUNCTION public.rv271_listing_board_ready();
COMMIT;
