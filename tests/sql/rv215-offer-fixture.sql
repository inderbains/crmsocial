-- Disposable PostgreSQL fixture mirroring the 056/063/142 transaction boundary.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE public.brokerage_members(user_id uuid PRIMARY KEY,brokerage_id uuid NOT NULL,role text NOT NULL);
CREATE TABLE public.transaction_reviewers(agent_id uuid PRIMARY KEY,admin_id uuid NOT NULL);
CREATE FUNCTION public.current_brokerage() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT brokerage_id FROM public.brokerage_members WHERE user_id=auth.uid() $$;
CREATE FUNCTION public.is_brokerage_admin(b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=auth.uid() AND brokerage_id=b AND role='admin') $$;
CREATE FUNCTION public.can_review_deal(u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.transaction_reviewers WHERE agent_id=u AND admin_id=auth.uid()) $$;
CREATE TABLE public.deal_files(id uuid PRIMARY KEY,user_id uuid NOT NULL,brokerage_id uuid,kind text NOT NULL,
 review_status text NOT NULL,rv_stage text,rv_deleted_at timestamptz,representation text NOT NULL DEFAULT 'listing',
 parent_listing_id uuid REFERENCES public.deal_files(id),address text NOT NULL DEFAULT 'Synthetic address');
CREATE TABLE public.deal_documents(id uuid PRIMARY KEY,deal_id uuid NOT NULL REFERENCES public.deal_files(id),path text NOT NULL);
CREATE TABLE public.deal_requirements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),deal_id uuid NOT NULL REFERENCES public.deal_files(id),
 label text NOT NULL,rv_phase text NOT NULL DEFAULT 'offer',rv_required boolean NOT NULL DEFAULT true,document_id uuid REFERENCES public.deal_documents(id),UNIQUE(deal_id,label));
CREATE TABLE storage.objects(bucket_id text NOT NULL,name text NOT NULL,PRIMARY KEY(bucket_id,name));
CREATE TABLE public.rv_compliance_templates(brokerage_id uuid,kind text,phase text,representation text,label text,required boolean,active boolean);
CREATE TABLE public.rv_transaction_notifications(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,deal_id uuid REFERENCES public.deal_files(id),
 recipient_id uuid NOT NULL,message text NOT NULL,read_at timestamptz);
ALTER TABLE public.deal_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv_transaction_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_documents ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.deal_files TO authenticated;
GRANT SELECT,UPDATE(read_at) ON public.rv_transaction_notifications TO authenticated;
GRANT SELECT ON public.deal_documents TO authenticated;
CREATE POLICY deal_read ON public.deal_files FOR SELECT TO authenticated USING (
 (user_id=auth.uid() AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
    AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')));
CREATE POLICY rv083_deal_boundary ON public.deal_files AS RESTRICTIVE FOR ALL TO public USING (
 (user_id=auth.uid() AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
    AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')));
CREATE POLICY test_permissive_writes ON public.deal_files FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY rv_notification_read ON public.rv_transaction_notifications FOR SELECT TO authenticated USING(
 recipient_id=auth.uid() AND EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=deal_id AND d.brokerage_id=public.current_brokerage()));
CREATE POLICY rv_notification_update ON public.rv_transaction_notifications FOR UPDATE TO authenticated USING(
 recipient_id=auth.uid() AND EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=deal_id AND d.brokerage_id=public.current_brokerage())) WITH CHECK(recipient_id=auth.uid());
CREATE POLICY document_read ON public.deal_documents FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=deal_id));
CREATE POLICY rv083_parent_boundary ON public.deal_documents AS RESTRICTIVE FOR SELECT TO public USING(EXISTS(SELECT 1 FROM public.deal_files d WHERE d.id=deal_id));
CREATE VIEW public.rv_tx_summary WITH (security_invoker=true) AS
 SELECT d.id,d.review_status,CASE WHEN d.kind='Sale' THEN d.rv_stage
 WHEN s.id IS NOT NULL THEN CASE WHEN s.rv_stage IN ('Sold','Completed','Archived') THEN 'Sold' ELSE 'Accepted offer' END
 ELSE 'Active' END AS display_status
 FROM public.deal_files d LEFT JOIN public.deal_files s ON s.parent_listing_id=d.id AND s.rv_stage IS DISTINCT FROM 'Collapsed';
GRANT SELECT ON public.rv_tx_summary TO authenticated;
INSERT INTO public.brokerage_members VALUES
 ('21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','agent'),
 ('21500000-0000-4000-8000-000000000002','21510000-0000-4000-8000-000000000001','admin'),
 ('21500000-0000-4000-8000-000000000003','21510000-0000-4000-8000-000000000001','admin'),
 ('21500000-0000-4000-8000-000000000004','21510000-0000-4000-8000-000000000002','admin'),
 ('21500000-0000-4000-8000-000000000005','21510000-0000-4000-8000-000000000001','agent');
INSERT INTO public.transaction_reviewers VALUES ('21500000-0000-4000-8000-000000000001','21500000-0000-4000-8000-000000000002');
INSERT INTO public.deal_files(id,user_id,brokerage_id,kind,review_status,rv_stage,parent_listing_id) VALUES
 ('21520000-0000-4000-8000-000000000001','21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','Listing','Approved',NULL,NULL),
 ('21520000-0000-4000-8000-000000000002','21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','Sale','Draft','Accepted offer','21520000-0000-4000-8000-000000000001'),
 ('21520000-0000-4000-8000-000000000003','21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','Sale','Draft','Accepted offer',NULL),
 ('21520000-0000-4000-8000-000000000004','21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','Listing','Draft',NULL,NULL),
 ('21520000-0000-4000-8000-000000000005','21500000-0000-4000-8000-000000000001','21510000-0000-4000-8000-000000000001','Sale','Draft','Accepted offer',NULL);
-- Existing complete offer, future incomplete offer, and private draft (no registered storage).
INSERT INTO public.deal_requirements(deal_id,label)
 SELECT d.id,t.label FROM public.deal_files d CROSS JOIN (VALUES
  ('Signed purchase and sale contract'),('Commission disclosure'),
  ('Disclosure of services / representation'),('FINTRAC identity verification — seller(s)')) t(label)
 WHERE d.kind='Sale';
INSERT INTO public.deal_documents(id,deal_id,path)
 SELECT r.id,r.deal_id,d.user_id::text||'/'||d.id::text||'/offer/'||r.id::text||'.pdf'
 FROM public.deal_requirements r JOIN public.deal_files d ON d.id=r.deal_id;
INSERT INTO storage.objects SELECT 'transaction-files',path FROM public.deal_documents
 WHERE deal_id IN ('21520000-0000-4000-8000-000000000002','21520000-0000-4000-8000-000000000003');
UPDATE public.deal_requirements SET document_id=id WHERE deal_id IN ('21520000-0000-4000-8000-000000000002','21520000-0000-4000-8000-000000000005');
UPDATE public.deal_requirements SET document_id=id WHERE deal_id='21520000-0000-4000-8000-000000000003' AND label<>'Commission disclosure';
-- Previous migration already recorded this completed-offer notification.
INSERT INTO public.rv_transaction_notifications(deal_id,recipient_id,message)
VALUES ('21520000-0000-4000-8000-000000000002','21500000-0000-4000-8000-000000000002','Accepted offer documents complete — pending firm sale');
