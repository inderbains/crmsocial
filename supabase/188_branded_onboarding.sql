-- 188: brokerage-branded transactional onboarding email and durable welcome outbox.
-- Install after 187 and managed brokerage mail / sent archive (182G,182K,182N).
BEGIN;
CREATE SCHEMA IF NOT EXISTS rv_onboarding_private;
REVOKE ALL ON SCHEMA rv_onboarding_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE IF NOT EXISTS rv_onboarding_private.brand(
 brokerage_id uuid PRIMARY KEY REFERENCES public.brokerages(id) ON DELETE CASCADE,
 color text NOT NULL CHECK(color ~ '^#[0-9A-Fa-f]{6}$'),
 logo text NOT NULL DEFAULT '' CHECK(length(logo)<=699052),
 mime text NOT NULL DEFAULT '' CHECK(mime IN ('','image/png','image/jpeg')),
 CHECK((logo='')=(mime='')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rv_onboarding_private.welcome(
 offer_id uuid PRIMARY KEY REFERENCES rv_agreement_private.acceptances(offer_id) ON DELETE RESTRICT,
 profile_id uuid NOT NULL UNIQUE REFERENCES public.office_agents(id) ON DELETE RESTRICT,
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id) ON DELETE RESTRICT,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','processing','accepted','failed','unknown')),
 created_at timestamptz NOT NULL DEFAULT now(),claimed_at timestamptz,
 log_id uuid UNIQUE REFERENCES public.rv_brokerage_mail_log(id) ON DELETE RESTRICT,
 provider_id text
);
ALTER TABLE rv_onboarding_private.brand ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_onboarding_private.welcome ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA rv_onboarding_private FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.rv188_mail_brand(p_brokerage uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('name',b.name,'color',coalesce(x.color,'#193e32'),'logo',coalesce(x.logo,''),'mime',coalesce(x.mime,''))
 FROM public.brokerages b LEFT JOIN rv_onboarding_private.brand x ON x.brokerage_id=b.id WHERE b.id=p_brokerage
$$;
CREATE OR REPLACE FUNCTION public.rv188_brand_get(p_brokerage uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.rv147_admin(auth.uid(),p_brokerage) THEN RAISE EXCEPTION 'Brokerage access unavailable' USING ERRCODE='42501'; END IF;
 RETURN public.rv188_mail_brand(p_brokerage);
END $$;
CREATE OR REPLACE FUNCTION public.rv188_brand_save(p_brokerage uuid,p_color text,p_logo text,p_mime text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b bytea;
BEGIN
 IF auth.uid() IS NULL OR NOT public.rv147_admin(auth.uid(),p_brokerage) THEN RAISE EXCEPTION 'Brokerage access unavailable' USING ERRCODE='42501'; END IF;
 IF p_color IS NULL OR p_color !~ '^#[0-9a-fA-F]{6}$' OR p_logo IS NULL OR p_mime IS NULL OR length(p_logo)>699052 THEN RAISE EXCEPTION 'Invalid branding'; END IF;
 IF p_logo<>'' THEN
  IF p_logo !~ '^[A-Za-z0-9+/]+={0,2}$' OR p_mime NOT IN ('image/png','image/jpeg') THEN RAISE EXCEPTION 'Use PNG or JPEG'; END IF;
  b:=decode(p_logo,'base64');
  IF octet_length(b)>524288 OR (p_mime='image/png' AND substring(b from 1 for 8)<>decode('89504e470d0a1a0a','hex')) OR (p_mime='image/jpeg' AND substring(b from 1 for 3)<>decode('ffd8ff','hex')) THEN RAISE EXCEPTION 'Logo must be matching PNG/JPEG, at most 512 KB'; END IF;
 ELSIF p_mime<>'' THEN RAISE EXCEPTION 'Invalid logo'; END IF;
 INSERT INTO rv_onboarding_private.brand(brokerage_id,color,logo,mime) VALUES(p_brokerage,p_color,p_logo,p_mime)
 ON CONFLICT(brokerage_id) DO UPDATE SET color=excluded.color,logo=excluded.logo,mime=excluded.mime,updated_at=now();
 RETURN public.rv188_mail_brand(p_brokerage);
END $$;
-- Only service-authenticated mail bridge may reserve a custom-domain invitation.
CREATE OR REPLACE FUNCTION public.rv188_reserve_custom_invite(p_user uuid,p_brokerage uuid,p_sender text,p_recipient text,p_subject text,p_request uuid,p_profile uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_brokerage::text,147));
 IF NOT public.rv147_admin(p_user,p_brokerage) OR NOT EXISTS(SELECT 1 FROM public.rv182g_brokerage_sender(p_user,p_brokerage) s WHERE s.email=p_sender)
 OR split_part(p_sender,'@',2)='realvolt.ca' OR NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.id=p_profile AND a.brokerage_id=p_brokerage AND a.status='Invited' AND a.user_id IS NULL AND a.email=lower(btrim(p_recipient))) THEN RAISE EXCEPTION 'Invitation authorization changed' USING ERRCODE='42501'; END IF;
 IF (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE brokerage_id=p_brokerage AND created_at>now()-interval '1 hour')>=20 OR (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE brokerage_id=p_brokerage AND created_at>now()-interval '1 day')>=100 THEN RAISE EXCEPTION 'Shared mailbox limit reached'; END IF;
 INSERT INTO public.rv_brokerage_mail_log(brokerage_id,actor_id,sender,recipient,subject,request_id) VALUES(p_brokerage,p_user,p_sender,p_recipient,p_subject,p_request) RETURNING id INTO result;
 RETURN result;
END $$;
-- Enqueue only initial invitation acceptance, not unrelated or historical agreements.
CREATE OR REPLACE FUNCTION rv_onboarding_private.enqueue(o rv_agreement_private.offers)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 INSERT INTO rv_onboarding_private.welcome(offer_id,profile_id,brokerage_id) VALUES(o.id,o.profile_id,o.brokerage_id)
 ON CONFLICT(profile_id) DO NOTHING;
END $$;
CREATE OR REPLACE FUNCTION public.rv_clerk_accept_invitation_186(p_profile uuid,p_name text,p_phone text,p_licence text,p_expected jsonb,p_agreement uuid,p_agreed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; p public.office_agents; o rv_agreement_private.offers; result jsonb;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.rv_invitation_details(p.id);
 o:=rv_agreement_private.validate(p,p_agreement,p_agreed);
 result:=public.rv_clerk_accept_invitation_186(p_profile,p_name,p_phone,p_licence,p_expected);
 PERFORM rv_agreement_private.sign(o,u,p_name);
 PERFORM rv_onboarding_private.enqueue(o);
 RETURN result;
END $$;
-- Preserve the pre-Clerk verified invitation path with the same mandatory consent.
CREATE OR REPLACE FUNCTION public.rv_accept_invitation(p_profile uuid,p_name text,p_phone text,p_licence text,p_expected jsonb,p_agreement uuid,p_agreed boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; p public.office_agents; o rv_agreement_private.offers;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.rv_invitation_details(p.id);
 o:=rv_agreement_private.validate(p,p_agreement,p_agreed);
 PERFORM public.rv_accept_invitation(p_profile,p_name,p_phone,p_licence,p_expected);
 PERFORM rv_agreement_private.sign(o,u,p_name);
 PERFORM rv_onboarding_private.enqueue(o);
END $$;

-- Recipient and document are obtained exclusively from the accepted immutable record.
-- The actor may be the verified signer or same-brokerage administrator. A worker is
-- permitted to claim a queued job with both inputs NULL. Processing/unknown are not retried.
CREATE OR REPLACE FUNCTION public.rv188_claim_welcome(p_offer uuid DEFAULT NULL,p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j rv_onboarding_private.welcome; o rv_agreement_private.offers; a rv_agreement_private.acceptances; admin uuid;
BEGIN
 IF (p_actor IS NULL)<>(p_offer IS NULL) THEN RETURN NULL; END IF;
 IF p_actor IS NULL THEN
  UPDATE public.rv_brokerage_mail_log l SET status='unknown' FROM rv_onboarding_private.welcome w WHERE w.log_id=l.id AND w.status='processing' AND w.claimed_at<now()-interval '30 minutes' AND l.status='pending';
  UPDATE rv_onboarding_private.welcome SET status='unknown' WHERE status='processing' AND claimed_at<now()-interval '30 minutes';
 END IF;
 SELECT w.* INTO j FROM rv_onboarding_private.welcome w JOIN rv_agreement_private.acceptances r ON r.offer_id=w.offer_id
 JOIN public.office_agents p ON p.id=w.profile_id AND p.brokerage_id=w.brokerage_id
 JOIN auth.users u ON u.id=r.accepted_by
 WHERE w.status='queued' AND (p_offer IS NULL OR w.offer_id=p_offer) AND (p_actor IS NULL OR p_actor=r.accepted_by OR public.rv147_admin(p_actor,w.brokerage_id))
 AND p.status='Active' AND p.user_id=r.accepted_by AND p.email=r.signer_email AND lower(u.email)=r.signer_email AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.user_id=u.id AND m.brokerage_id=w.brokerage_id)
 AND (SELECT count(*) FROM public.rv_brokerage_mail_log l WHERE l.brokerage_id=w.brokerage_id AND l.created_at>now()-interval '1 hour')<20
 AND (SELECT count(*) FROM public.rv_brokerage_mail_log l WHERE l.brokerage_id=w.brokerage_id AND l.created_at>now()-interval '1 day')<100
 ORDER BY w.created_at FOR UPDATE OF w SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 UPDATE rv_onboarding_private.welcome SET status='processing',claimed_at=now() WHERE offer_id=j.offer_id;
 SELECT * INTO o FROM rv_agreement_private.offers WHERE id=j.offer_id;
 SELECT * INTO a FROM rv_agreement_private.acceptances WHERE offer_id=j.offer_id;
 SELECT m.user_id INTO admin FROM public.brokerage_members m WHERE m.brokerage_id=j.brokerage_id AND m.role='admin' AND public.rv147_admin(m.user_id,j.brokerage_id) ORDER BY m.user_id LIMIT 1;
 RETURN jsonb_build_object('id',j.offer_id,'brokerage_id',j.brokerage_id,'admin_id',admin,'agreement',rv_agreement_private.pack(o),'recipient',a.signer_email,'signer_name',a.signer_name,'brokerage_name',o.terms->>'brokerage_name');
END $$;
CREATE OR REPLACE FUNCTION public.rv188_reserve_welcome(p_offer uuid,p_sender text,p_admin uuid,p_subject text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j rv_onboarding_private.welcome; a rv_agreement_private.acceptances; result uuid;
BEGIN
 SELECT * INTO j FROM rv_onboarding_private.welcome WHERE offer_id=p_offer FOR UPDATE;
 IF NOT FOUND OR j.status<>'processing' OR j.log_id IS NOT NULL THEN RAISE EXCEPTION 'Welcome job unavailable'; END IF;
 SELECT * INTO a FROM rv_agreement_private.acceptances WHERE offer_id=p_offer;
 IF NOT EXISTS(SELECT 1 FROM public.office_agents p JOIN auth.users u ON u.id=p.user_id JOIN public.brokerage_members m ON m.user_id=u.id AND m.brokerage_id=p.brokerage_id WHERE p.id=j.profile_id AND p.brokerage_id=j.brokerage_id AND p.status='Active' AND p.user_id=a.accepted_by AND p.email=a.signer_email AND lower(u.email)=a.signer_email AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) THEN RAISE EXCEPTION 'Membership changed'; END IF;
 IF p_sender<>'notifications@realvolt.ca' AND (p_admin IS NULL OR NOT public.rv147_admin(p_admin,j.brokerage_id) OR NOT EXISTS(SELECT 1 FROM public.rv182g_brokerage_sender(p_admin,j.brokerage_id) s WHERE s.email=p_sender)) THEN RAISE EXCEPTION 'Sender unavailable'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(j.brokerage_id::text,147));
 IF (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE brokerage_id=j.brokerage_id AND created_at>now()-interval '1 hour')>=20 OR (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE brokerage_id=j.brokerage_id AND created_at>now()-interval '1 day')>=100 THEN RAISE EXCEPTION 'Shared mailbox limit reached'; END IF;
 INSERT INTO public.rv_brokerage_mail_log(brokerage_id,actor_id,sender,recipient,subject,request_id,body) VALUES(j.brokerage_id,coalesce(p_admin,a.accepted_by),p_sender,a.signer_email,p_subject,j.offer_id,'Welcome email with accepted brokerage agreement attached.') RETURNING id INTO result;
 UPDATE rv_onboarding_private.welcome SET log_id=result WHERE offer_id=p_offer;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.rv188_finish_welcome(p_offer uuid,p_status text,p_provider text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE j rv_onboarding_private.welcome;
BEGIN
 SELECT * INTO j FROM rv_onboarding_private.welcome WHERE offer_id=p_offer FOR UPDATE;
 IF NOT FOUND OR j.status<>'processing' OR p_status NOT IN ('accepted','failed','unknown') OR (p_status='accepted' AND (j.log_id IS NULL OR nullif(p_provider,'') IS NULL)) THEN RETURN false; END IF;
 IF j.log_id IS NOT NULL THEN UPDATE public.rv_brokerage_mail_log SET status=p_status,provider_id=p_provider WHERE id=j.log_id; END IF;
 UPDATE rv_onboarding_private.welcome SET status=p_status,provider_id=p_provider WHERE offer_id=p_offer;
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION public.rv188_welcome_status(p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.office_agents; j rv_onboarding_private.welcome;
BEGIN
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile;
 IF NOT FOUND OR auth.uid() IS NULL OR (p.user_id IS DISTINCT FROM auth.uid() AND NOT public.rv147_admin(auth.uid(),p.brokerage_id)) THEN RAISE EXCEPTION 'Welcome status unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO j FROM rv_onboarding_private.welcome WHERE profile_id=p.id;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('id',j.offer_id,'status',j.status);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA rv_onboarding_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.rv188_mail_brand(uuid),public.rv188_reserve_custom_invite(uuid,uuid,text,text,text,uuid,uuid),public.rv188_claim_welcome(uuid,uuid),public.rv188_reserve_welcome(uuid,text,uuid,text),public.rv188_finish_welcome(uuid,text,text),public.rv188_brand_get(uuid),public.rv188_brand_save(uuid,text,text,text),public.rv188_welcome_status(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv188_mail_brand(uuid),public.rv188_reserve_custom_invite(uuid,uuid,text,text,text,uuid,uuid),public.rv188_claim_welcome(uuid,uuid),public.rv188_reserve_welcome(uuid,text,uuid,text),public.rv188_finish_welcome(uuid,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.rv188_brand_get(uuid),public.rv188_brand_save(uuid,text,text,text),public.rv188_welcome_status(uuid) TO authenticated;
COMMIT;
