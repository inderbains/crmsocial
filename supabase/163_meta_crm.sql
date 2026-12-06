BEGIN;
CREATE TABLE IF NOT EXISTS public.rv163_lead_routes (
 page_id text PRIMARY KEY CHECK(page_id ~ '^[0-9]+$'),
 owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 asset_id uuid NOT NULL REFERENCES public.rv_meta_assets(id) ON DELETE CASCADE,
 contact_type text NOT NULL CHECK(contact_type IN ('Buyer','Seller','Buyer & seller','Other')),
 enabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.rv163_lead_receipts (
 lead_id text PRIMARY KEY CHECK(lead_id ~ '^[0-9]+$'),
 page_id text NOT NULL, owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 contact_id uuid REFERENCES public.crm_contacts(id) ON DELETE SET NULL,
 form_id text NOT NULL DEFAULT '', ad_id text NOT NULL DEFAULT '', campaign_id text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv163_lead_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv163_lead_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv163_lead_routes, public.rv163_lead_receipts FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.rv163_lead_routes,public.rv163_lead_receipts TO authenticated;
GRANT ALL ON public.rv163_lead_routes,public.rv163_lead_receipts TO service_role;
DROP POLICY IF EXISTS rv163_route_read ON public.rv163_lead_routes;
CREATE POLICY rv163_route_read ON public.rv163_lead_routes FOR SELECT TO authenticated USING(owner_user_id=(SELECT auth.uid()));
DROP POLICY IF EXISTS rv163_receipt_read ON public.rv163_lead_receipts;
CREATE POLICY rv163_receipt_read ON public.rv163_lead_receipts FOR SELECT TO authenticated USING(owner_user_id=(SELECT auth.uid()));
CREATE OR REPLACE FUNCTION public.rv163_import_lead(p_page text,p_lead text,p_asset uuid,p_owner uuid,p_name text,p_email text,p_phone text,p_form text,p_ad text,p_campaign text,p_area text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.rv163_lead_routes%ROWTYPE; cid uuid; matches uuid[]; new_contact boolean:=false;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_lead,163));
 IF EXISTS(SELECT 1 FROM public.rv163_lead_receipts WHERE lead_id=p_lead) THEN RETURN 'duplicate'; END IF;
 SELECT * INTO r FROM public.rv163_lead_routes WHERE page_id=p_page AND asset_id=p_asset AND owner_user_id=p_owner AND enabled FOR UPDATE;
 IF NOT FOUND THEN RETURN 'disabled'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.rv_meta_assets a JOIN public.rv_meta_connections c ON c.id=a.connection_id JOIN auth.users u ON u.id=c.owner_user_id WHERE a.id=p_asset AND a.meta_asset_id=p_page AND a.asset_type='facebook_page' AND a.status='available' AND c.owner_user_id=p_owner AND c.connection_scope='agent' AND c.connection_status='connected' AND c.granted_scopes @> ARRAY['leads_retrieval','pages_manage_metadata']::text[] AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) OR EXISTS(SELECT 1 FROM public.office_agents WHERE user_id=p_owner AND status='Inactive') THEN RETURN 'disabled'; END IF;
 p_name:=left(trim(coalesce(p_name,'')),150); p_email:=lower(trim(coalesce(p_email,''))); p_phone:=trim(coalesce(p_phone,''));
 IF p_name='' OR length(p_email)>240 OR length(p_phone)>40 OR (p_email='' AND length(regexp_replace(p_phone,'[^0-9]','','g'))<7) OR (p_email<>'' AND p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') THEN RAISE EXCEPTION 'Invalid lead fields'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,164));
 SELECT array_agg(id) INTO matches FROM public.crm_contacts WHERE user_id=p_owner AND ((p_email<>'' AND lower(trim(email))=p_email) OR (length(regexp_replace(p_phone,'[^0-9]','','g'))>=7 AND regexp_replace(phone,'[^0-9]','','g')=regexp_replace(p_phone,'[^0-9]','','g')));
 IF coalesce(cardinality(matches),0)>1 THEN RAISE EXCEPTION 'Ambiguous contact match'; END IF;
 cid:=matches[1];
 IF cid IS NULL THEN
  INSERT INTO public.crm_contacts(user_id,full_name,email,phone,contact_type,stage,source,preferred_area,tags,communication_consent)
  VALUES(p_owner,p_name,p_email,p_phone,r.contact_type,'New','Meta Lead Ads',left(coalesce(p_area,''),200),ARRAY['Meta live lead'],'Unknown') RETURNING id INTO cid;
  new_contact:=true;
 END IF;
 INSERT INTO public.rv163_lead_receipts(lead_id,page_id,owner_user_id,contact_id,form_id,ad_id,campaign_id) VALUES(p_lead,p_page,p_owner,cid,left(coalesce(p_form,''),40),left(coalesce(p_ad,''),40),left(coalesce(p_campaign,''),40));
 INSERT INTO public.crm_notes(user_id,contact_id,body,activity_type) VALUES(p_owner,cid,'Meta lead form submitted. Form: '||left(coalesce(p_form,''),40)||' · Ad: '||left(coalesce(p_ad,''),40),'Note');
 IF NOT new_contact OR NOT EXISTS(SELECT 1 FROM public.crm_tasks WHERE user_id=p_owner AND contact_id=cid AND completed=false) THEN
  INSERT INTO public.crm_tasks(user_id,contact_id,title,due_date,priority) VALUES(p_owner,cid,'Respond to Meta inquiry — '||p_name,CURRENT_DATE,'High');
 END IF;
 RETURN 'imported';
END $$;
REVOKE ALL ON FUNCTION public.rv163_import_lead(text,text,uuid,uuid,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv163_import_lead(text,text,uuid,uuid,text,text,text,text,text,text,text) TO service_role;
COMMIT;
