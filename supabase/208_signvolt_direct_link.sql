-- Direct invitation-link access. A link is a bearer credential; do not claim OTP
-- verification for access without a code. Preserve signature submission and consent.
BEGIN;
ALTER TABLE public.sign_recipients ADD COLUMN IF NOT EXISTS link_accessed_at timestamptz;

CREATE OR REPLACE FUNCTION public.sign_open_link(recipient uuid, invitation_hash text, new_session_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.sign_recipients; e public.sign_envelopes; first_open boolean;
BEGIN
 IF invitation_hash IS NULL OR invitation_hash !~ '^[a-f0-9]{64}$'
    OR new_session_hash IS NULL OR new_session_hash !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT * INTO r FROM public.sign_recipients WHERE id=recipient;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Same lock order as claim_invitation and submit_values; recheck the current hash
 -- after locking so a resent or voided link cannot mint a new signing session.
 SELECT * INTO e FROM public.sign_envelopes WHERE id=r.envelope_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO r FROM public.sign_recipients WHERE id=recipient FOR UPDATE;
 IF NOT FOUND OR r.token_hash IS DISTINCT FROM invitation_hash
    OR r.status NOT IN ('Invited','Viewed','Signed') OR r.invited_at IS NULL
    OR e.status NOT IN ('Sent','Completing','Completed')
    OR (e.status<>'Completed' AND e.expires_at<=now())
    OR (e.status='Completed' AND (e.completed_at IS NULL OR e.completed_at<now()-interval '90 days'))
    OR (e.status<>'Sent' AND r.status<>'Signed') THEN RETURN false; END IF;
 IF e.sequential AND EXISTS(SELECT 1 FROM public.sign_recipients
     WHERE envelope_id=e.id AND signing_order<r.signing_order AND status<>'Signed') THEN RETURN false; END IF;
 first_open := r.link_accessed_at IS NULL;
 UPDATE public.sign_recipients SET
   session_hash=new_session_hash, session_expires_at=now()+interval '1 hour',
   otp_hash=NULL,
   link_accessed_at=CASE WHEN status='Signed' THEN link_accessed_at ELSE COALESCE(link_accessed_at,now()) END,
   status=CASE WHEN status='Signed' THEN 'Signed' ELSE 'Viewed' END
 WHERE id=r.id;
 IF first_open AND r.status<>'Signed' THEN
  INSERT INTO public.sign_events(envelope_id,recipient_id,event,details)
    VALUES(e.id,r.id,'Signing invitation link accessed',jsonb_build_object('method','invitation_link','otp_verified',false));
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.sign_open_link(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sign_open_link(uuid,text,text) TO service_role;
COMMIT;
