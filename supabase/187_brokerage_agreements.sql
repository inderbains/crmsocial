-- 187: versioned, electronically accepted brokerage agreements.
-- Apply after 186 and 092a/b/c. No legacy acceptances are backfilled or claimed as signed.
-- Coordinate this migration with the new frontend: older acceptance RPC signatures
-- are deliberately disabled for authenticated callers so the contract cannot be bypassed.
BEGIN;
CREATE SCHEMA IF NOT EXISTS rv_agreement_private;
REVOKE ALL ON SCHEMA rv_agreement_private FROM PUBLIC,anon,authenticated;
CREATE TABLE IF NOT EXISTS rv_agreement_private.offers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 profile_id uuid NOT NULL REFERENCES public.office_agents(id) ON DELETE RESTRICT,
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id) ON DELETE RESTRICT,
 version integer NOT NULL CHECK(version>0),
 terms jsonb NOT NULL,
 clauses text NOT NULL CHECK(char_length(clauses) BETWEEN 1 AND 12000),
 document_text text NOT NULL,
 published_by uuid,
 published_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(profile_id,version)
);
CREATE TABLE IF NOT EXISTS rv_agreement_private.acceptances (
 offer_id uuid PRIMARY KEY REFERENCES rv_agreement_private.offers(id) ON DELETE RESTRICT,
 accepted_by uuid NOT NULL,
 signer_email text NOT NULL,
 signer_name text NOT NULL CHECK(char_length(signer_name) BETWEEN 1 AND 150),
 accepted_at timestamptz NOT NULL DEFAULT now(),
 consent text NOT NULL CHECK(consent='I have read and agree to this brokerage agreement. My typed name records my electronic acceptance.')
);
ALTER TABLE rv_agreement_private.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE rv_agreement_private.acceptances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA rv_agreement_private FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION rv_agreement_private.no_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN RAISE EXCEPTION 'Agreement versions and acceptances are append-only'; END $$;
DROP TRIGGER IF EXISTS rv187_offer_immutable ON rv_agreement_private.offers;
CREATE TRIGGER rv187_offer_immutable BEFORE UPDATE OR DELETE ON rv_agreement_private.offers FOR EACH ROW EXECUTE FUNCTION rv_agreement_private.no_mutation();
DROP TRIGGER IF EXISTS rv187_receipt_immutable ON rv_agreement_private.acceptances;
CREATE TRIGGER rv187_receipt_immutable BEFORE UPDATE OR DELETE ON rv_agreement_private.acceptances FOR EACH ROW EXECUTE FUNCTION rv_agreement_private.no_mutation();

-- Only public, commercial membership fields are captured, never CRM or transaction data.
CREATE OR REPLACE FUNCTION rv_agreement_private.plan(p public.office_agents)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object(
 'brokerage_id',(p).brokerage_id,'brokerage_name',b.name,'profile_id',(p).id,'agent_name',(p).full_name,'email',(p).email,
 'agent_split',(p).agent_split,'brokerage_split',100-(p).agent_split,
 'monthly_office_fee',(p).monthly_office_fee,'monthly_software_fee',(p).monthly_software_fee,'monthly_board_fee',(p).monthly_board_fee,
 'fee_gst_rate',(p).fee_gst_rate,'commission_gst_rate',(p).commission_gst_rate,
 'billing_method',(p).billing_method,'start_date',(p).start_date)
 FROM public.brokerages b WHERE b.id=(p).brokerage_id
$$;
CREATE OR REPLACE FUNCTION rv_agreement_private.default_clauses()
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT 'Membership: I confirm that I wish to join the identified brokerage and have reviewed the commission allocation and monthly fees stated above.

Billing: The above collection method is recorded for the membership. This acceptance does not collect payment or establish a recurring card authorization; any separate payment setup is completed independently.

Changes: A revised agreement can be issued for review and acceptance. Previously accepted versions are retained. Separate required brokerage, regulatory or employment/contractor documents must be completed independently.'
$$;
CREATE OR REPLACE FUNCTION rv_agreement_private.render(t jsonb,c text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT concat_ws(E'\n',
 'BROKERAGE MEMBERSHIP AGREEMENT','',
 'Brokerage: '||(t->>'brokerage_name'),
 'Agent: '||(t->>'agent_name'),
 'Verified invitation email: '||(t->>'email'),
 'Membership start date: '||(t->>'start_date'),'',
 'COMMISSION AND MONTHLY FEES',
 'Agent commission share: '||(t->>'agent_split')||'%',
 'Brokerage commission share: '||(t->>'brokerage_split')||'%',
 'Commission GST rate: '||(t->>'commission_gst_rate')||'%',
 'Office fee: CAD '||(t->>'monthly_office_fee')||' per month',
 'Software fee: CAD '||(t->>'monthly_software_fee')||' per month',
 'Board fee: CAD '||(t->>'monthly_board_fee')||' per month',
 'Fee GST rate: '||(t->>'fee_gst_rate')||'%',
 'Collection method: '||(t->>'billing_method'),'',
 'AGREEMENT TERMS',c,'',
 'ELECTRONIC ACCEPTANCE',
 'I have read and agree to this brokerage agreement. My typed name records my electronic acceptance.')
$$;
CREATE OR REPLACE FUNCTION rv_agreement_private.pack(o rv_agreement_private.offers)
RETURNS jsonb LANGUAGE sql STABLE SET search_path='' AS $$
 SELECT jsonb_build_object('id',(o).id,'version',(o).version,'profile_id',(o).profile_id,'terms',(o).terms,
 'clauses',(o).clauses,'document_text',(o).document_text,'published_at',(o).published_at,
 'acceptance',(SELECT jsonb_build_object('signer_name',a.signer_name,'signer_email',a.signer_email,
 'accepted_at',a.accepted_at,'consent',a.consent) FROM rv_agreement_private.acceptances a WHERE a.offer_id=(o).id))
$$;
-- Every writer locks the profile first (after the existing auth-user lock for acceptance).
-- A new version supersedes unaccepted offers without modifying the old rows.
CREATE OR REPLACE FUNCTION rv_agreement_private.issue(p public.office_agents,c text,actor uuid)
RETURNS rv_agreement_private.offers LANGUAGE plpgsql SET search_path='' AS $$
DECLARE t jsonb; o rv_agreement_private.offers; v integer;
BEGIN
 t:=rv_agreement_private.plan(p);
 IF t IS NULL OR c IS NULL OR char_length(btrim(c)) NOT BETWEEN 1 AND 12000 THEN RAISE EXCEPTION 'Invalid agreement terms'; END IF;
 SELECT coalesce(max(version),0)+1 INTO v FROM rv_agreement_private.offers WHERE profile_id=p.id;
 INSERT INTO rv_agreement_private.offers(profile_id,brokerage_id,version,terms,clauses,document_text,published_by)
 VALUES(p.id,p.brokerage_id,v,t,btrim(c),rv_agreement_private.render(t,btrim(c)),actor)
 RETURNING * INTO o;
 RETURN o;
END $$;
CREATE OR REPLACE FUNCTION rv_agreement_private.validate(p public.office_agents,offer uuid,agreed boolean)
RETURNS rv_agreement_private.offers LANGUAGE plpgsql SET search_path='' AS $$
DECLARE o rv_agreement_private.offers;
BEGIN
 IF agreed IS DISTINCT FROM true OR offer IS NULL THEN RAISE EXCEPTION 'Explicit agreement acceptance is required'; END IF;
 SELECT * INTO o FROM rv_agreement_private.offers WHERE profile_id=p.id AND brokerage_id=p.brokerage_id ORDER BY version DESC LIMIT 1;
 IF NOT FOUND OR o.id IS DISTINCT FROM offer OR o.terms IS DISTINCT FROM rv_agreement_private.plan(p)
 THEN RAISE EXCEPTION 'Agreement changed. Ask your brokerage to publish updated terms, then review again.'; END IF;
 RETURN o;
END $$;
CREATE OR REPLACE FUNCTION rv_agreement_private.sign(o rv_agreement_private.offers,u auth.users,n text)
RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF u.id IS NULL OR u.email_confirmed_at IS NULL OR coalesce(u.banned_until>now(),false)
 OR lower(u.email) IS DISTINCT FROM o.terms->>'email'
 OR char_length(btrim(coalesce(n,''))) NOT BETWEEN 1 AND 150 THEN
  RAISE EXCEPTION 'Verified signer and full name required' USING ERRCODE='42501';
 END IF;
 INSERT INTO rv_agreement_private.acceptances(offer_id,accepted_by,signer_email,signer_name,consent)
 VALUES(o.id,u.id,lower(u.email),btrim(n),'I have read and agree to this brokerage agreement. My typed name records my electronic acceptance.');
END $$;
-- Admin/editor and agent history. An agent can see only their own receipts and current offer.
CREATE OR REPLACE FUNCTION public.rv_agreements_list_187(p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.office_agents; admin boolean; actor uuid:=auth.uid(); result jsonb;
BEGIN
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile;
 IF NOT FOUND OR actor IS NULL THEN RAISE EXCEPTION 'Agreement unavailable' USING ERRCODE='42501'; END IF;
 admin:=coalesce(public.is_brokerage_admin(p.brokerage_id),false);
 IF NOT admin AND p.user_id IS DISTINCT FROM actor THEN RAISE EXCEPTION 'Agreement unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(rv_agreement_private.pack(o) ORDER BY o.version DESC),'[]'::jsonb) INTO result
 FROM rv_agreement_private.offers o LEFT JOIN rv_agreement_private.acceptances a ON a.offer_id=o.id
 WHERE o.profile_id=p.id AND o.brokerage_id=p.brokerage_id
 AND (admin OR a.accepted_by=actor OR (p.status='Active' AND a.offer_id IS NULL
 AND (o.terms->>'email')=p.email AND o.version=(SELECT max(v.version) FROM rv_agreement_private.offers v WHERE v.profile_id=p.id)));
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.rv_agreement_publish_187(p_profile uuid,p_clauses text,p_expected_version integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.office_agents; o rv_agreement_private.offers; v integer;
BEGIN
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR NOT coalesce(public.is_brokerage_admin(p.brokerage_id),false)
 OR p.status NOT IN ('Invited','Active') THEN RAISE EXCEPTION 'Agreement unavailable' USING ERRCODE='42501'; END IF;
 SELECT coalesce(max(version),0) INTO v FROM rv_agreement_private.offers WHERE profile_id=p.id;
 IF p_expected_version IS DISTINCT FROM v THEN RAISE EXCEPTION 'Another version was published. Refresh and review it first.'; END IF;
 o:=rv_agreement_private.issue(p,p_clauses,auth.uid());
 RETURN rv_agreement_private.pack(o);
END $$;
-- A verified invited identity can retrieve the exact current offer. The platform
-- default is generated once if the brokerage has not published one itself.
CREATE OR REPLACE FUNCTION public.rv_agreement_invite_187(p_profile uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.office_agents; o rv_agreement_private.offers;
BEGIN
 PERFORM 1 FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Verified invitation required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='42501'; END IF;
 PERFORM public.rv_invitation_details(p.id);
 SELECT * INTO o FROM rv_agreement_private.offers WHERE profile_id=p.id AND brokerage_id=p.brokerage_id ORDER BY version DESC LIMIT 1;
 IF NOT FOUND THEN o:=rv_agreement_private.issue(p,rv_agreement_private.default_clauses(),NULL); END IF;
 IF o.terms IS DISTINCT FROM rv_agreement_private.plan(p) THEN RAISE EXCEPTION 'Brokerage plan changed. Ask the brokerage to publish updated agreement terms.'; END IF;
 RETURN rv_agreement_private.pack(o);
END $$;
-- New checked overload. The existing identity/membership implementation remains
-- authoritative and executes in the same transaction as the acceptance receipt.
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
END $$;
-- Agents already enrolled may accept newly published versions, not re-enroll.
-- This records consent only; it does not alter fees, payouts, access, or billing.
CREATE OR REPLACE FUNCTION public.rv_agreement_accept_187(p_profile uuid,p_agreement uuid,p_name text,p_agreed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u auth.users; p public.office_agents; o rv_agreement_private.offers;
BEGIN
 SELECT * INTO u FROM auth.users WHERE id=auth.uid() FOR UPDATE;
 IF NOT FOUND OR u.email_confirmed_at IS NULL OR coalesce(u.banned_until>now(),false) THEN
 RAISE EXCEPTION 'Verified agent required' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM public.office_agents WHERE id=p_profile FOR UPDATE;
 IF NOT FOUND OR p.status<>'Active' OR p.user_id IS DISTINCT FROM u.id OR p.email IS DISTINCT FROM lower(u.email)
 OR NOT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=u.id AND brokerage_id=p.brokerage_id) THEN
 RAISE EXCEPTION 'Agreement unavailable' USING ERRCODE='42501'; END IF;
 o:=rv_agreement_private.validate(p,p_agreement,p_agreed);
 IF EXISTS(SELECT 1 FROM rv_agreement_private.acceptances WHERE offer_id=o.id) THEN
  IF NOT EXISTS(SELECT 1 FROM rv_agreement_private.acceptances WHERE offer_id=o.id AND accepted_by=u.id) THEN RAISE EXCEPTION 'Agreement already accepted'; END IF;
 ELSE PERFORM rv_agreement_private.sign(o,u,p_name);
 END IF;
 RETURN rv_agreement_private.pack(o);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA rv_agreement_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.rv_clerk_accept_invitation_186(uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.rv_accept_invitation(uuid,text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.accept_office_invitation(uuid,text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.rv_agreements_list_187(uuid),public.rv_agreement_publish_187(uuid,text,integer),public.rv_agreement_invite_187(uuid),
 public.rv_clerk_accept_invitation_186(uuid,text,text,text,jsonb,uuid,boolean),public.rv_accept_invitation(uuid,text,text,text,jsonb,uuid,boolean),
 public.rv_agreement_accept_187(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv_agreements_list_187(uuid),public.rv_agreement_publish_187(uuid,text,integer),public.rv_agreement_invite_187(uuid),
 public.rv_clerk_accept_invitation_186(uuid,text,text,text,jsonb,uuid,boolean),public.rv_accept_invitation(uuid,text,text,text,jsonb,uuid,boolean),
 public.rv_agreement_accept_187(uuid,uuid,text,boolean) TO authenticated;
COMMIT;
