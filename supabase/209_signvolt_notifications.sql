-- Personal SignVolt notifications. No brokerage-wide notification visibility.
BEGIN;
CREATE TABLE IF NOT EXISTS public.rv_signvolt_notifications(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 envelope_id uuid NOT NULL REFERENCES public.sign_envelopes(id) ON DELETE CASCADE,
 signer_id uuid REFERENCES public.sign_recipients(id) ON DELETE CASCADE,
 event_key text NOT NULL UNIQUE,
 event_type text NOT NULL CHECK(event_type IN ('opened','signed','completed')),
 title text NOT NULL,
 signer_name text,
 created_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz
);
CREATE INDEX IF NOT EXISTS rv209_unread_idx ON public.rv_signvolt_notifications(user_id,created_at DESC,id DESC) WHERE read_at IS NULL;
ALTER TABLE public.rv_signvolt_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv_signvolt_notifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv_signvolt_notifications FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.rv_signvolt_notifications TO authenticated;
GRANT UPDATE(read_at) ON public.rv_signvolt_notifications TO authenticated;
DROP POLICY IF EXISTS rv209_owner_access ON public.rv_signvolt_notifications;
CREATE POLICY rv209_owner_access ON public.rv_signvolt_notifications FOR ALL TO authenticated
 USING(user_id=(SELECT auth.uid())) WITH CHECK(user_id=(SELECT auth.uid()));
DROP POLICY IF EXISTS rv209_owner_boundary ON public.rv_signvolt_notifications;
CREATE POLICY rv209_owner_boundary ON public.rv_signvolt_notifications AS RESTRICTIVE FOR ALL TO authenticated,anon
 USING(user_id=(SELECT auth.uid())) WITH CHECK(user_id=(SELECT auth.uid()));

-- Report a rendered PDF only after the recipient has opened an active, valid
-- invitation session. A link access alone creates no "opened" notification.
CREATE OR REPLACE FUNCTION public.rv209_document_opened(p_recipient uuid,p_invitation_hash text,p_session_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.sign_recipients; e public.sign_envelopes; inserted bigint;
BEGIN
 IF p_invitation_hash IS NULL OR p_invitation_hash !~ '^[a-f0-9]{64}$'
    OR p_session_hash IS NULL OR p_session_hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT * INTO r FROM public.sign_recipients WHERE id=p_recipient;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO e FROM public.sign_envelopes WHERE id=r.envelope_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO r FROM public.sign_recipients WHERE id=p_recipient FOR UPDATE;
 IF NOT FOUND OR r.token_hash IS DISTINCT FROM p_invitation_hash
    OR r.session_hash IS DISTINCT FROM p_session_hash OR r.session_expires_at IS NULL
    OR r.session_expires_at<=now() OR r.status<>'Viewed'
    OR e.status<>'Sent' OR e.expires_at<=now() THEN RETURN false; END IF;
 INSERT INTO public.rv_signvolt_notifications(user_id,envelope_id,signer_id,event_key,event_type,title,signer_name)
 VALUES(e.user_id,e.id,r.id,'opened:'||r.id,'opened',e.title,r.name)
 ON CONFLICT(event_key) DO NOTHING RETURNING id INTO inserted;
 IF inserted IS NOT NULL THEN
  INSERT INTO public.sign_events(envelope_id,recipient_id,event,details)
  VALUES(e.id,r.id,'Document opened',jsonb_build_object('source','signer_pdf_render_report'));
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.rv209_document_opened(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv209_document_opened(uuid,text,text) TO service_role;

-- Signed and completed notices are committed atomically with the actual
-- database status change, including when the final PDF is generated on retry.
CREATE OR REPLACE FUNCTION public.rv209_signer_signed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.rv_signvolt_notifications(user_id,envelope_id,signer_id,event_key,event_type,title,signer_name)
 SELECT e.user_id,e.id,NEW.id,'signed:'||NEW.id,'signed',e.title,COALESCE(NULLIF(NEW.legal_name,''),NEW.name)
 FROM public.sign_envelopes e WHERE e.id=NEW.envelope_id
 ON CONFLICT(event_key) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv209_signer_signed() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv209_signer_signed ON public.sign_recipients;
CREATE TRIGGER rv209_signer_signed AFTER UPDATE OF status ON public.sign_recipients
 FOR EACH ROW WHEN(OLD.status IS DISTINCT FROM NEW.status AND NEW.status='Signed')
 EXECUTE FUNCTION public.rv209_signer_signed();

CREATE OR REPLACE FUNCTION public.rv209_envelope_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.rv_signvolt_notifications(user_id,envelope_id,event_key,event_type,title)
 VALUES(NEW.user_id,NEW.id,'completed:'||NEW.id,'completed',NEW.title)
 ON CONFLICT(event_key) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv209_envelope_completed() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv209_envelope_completed ON public.sign_envelopes;
CREATE TRIGGER rv209_envelope_completed AFTER UPDATE OF status ON public.sign_envelopes
 FOR EACH ROW WHEN(OLD.status IS DISTINCT FROM NEW.status AND NEW.status='Completed' AND NEW.final_path IS NOT NULL AND NEW.final_sha256 IS NOT NULL AND NEW.certificate_path IS NOT NULL)
 EXECUTE FUNCTION public.rv209_envelope_completed();
COMMIT;
