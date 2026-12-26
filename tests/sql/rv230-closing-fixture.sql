-- Extend disposable 229 fixtures only, with the actual old statement function.
CREATE SCHEMA storage;
CREATE TABLE storage.objects(bucket_id text,name text);
ALTER TABLE public.deal_documents ADD COLUMN name text,ADD COLUMN path text,ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.deal_requirements ADD COLUMN label text, ADD COLUMN rv_phase text,
 ADD COLUMN rv_waiver_reason text, ADD COLUMN rv_verified_by uuid, ADD COLUMN rv_verified_at timestamptz,
 ADD UNIQUE(deal_id,label);
CREATE TABLE public.closing_deliveries(request_key text,deal_id uuid,brokerage_id uuid,status text,created_by uuid,side text,recipient_email text);
CREATE TABLE public.agent_payouts(id uuid PRIMARY KEY,deal_id uuid,brokerage_id uuid,status text,paid_date date,ledger_id uuid);
CREATE TABLE public.transaction_audit_events(deal_id uuid,actor_id uuid,action text,new_values jsonb);
INSERT INTO public.deal_files(id,user_id,brokerage_id,review_status,rv_stage) VALUES
 ('90000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000000','Approved','Sold');
INSERT INTO public.closing_deliveries VALUES
 ('accepted-fixture','90000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000000','accepted','00000000-0000-0000-0000-000000000007','seller','lawyer@example.test'),
 ('pending-fixture','90000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000000','pending','00000000-0000-0000-0000-000000000007','seller','lawyer@example.test');
INSERT INTO storage.objects VALUES('transaction-files','rv-system/90000000-0000-0000-0000-000000000007/closing/seller/cir/'||repeat('a',64)||'.pdf');
CREATE OR REPLACE FUNCTION public.rv099_register_statement(p_deal uuid,p_actor uuid,p_payout uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; p public.agent_payouts; doc_id uuid; file_path text;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR d.kind<>'Sale' OR d.rv_stage<>'Completed' OR d.review_status<>'Approved'
 OR NOT d.rv_funds_verified OR d.rv_completion_letter IS NULL OR d.rv_completed_date IS NULL OR d.rv_deleted_at IS NOT NULL
 OR NOT EXISTS (SELECT 1 FROM public.brokerage_members m JOIN public.brokerage_members o ON o.brokerage_id=m.brokerage_id
 JOIN public.transaction_reviewers r ON r.agent_id=o.user_id AND r.admin_id=m.user_id
 WHERE m.user_id=p_actor AND m.role='admin' AND m.brokerage_id=d.brokerage_id AND o.user_id=d.user_id)
 THEN RAISE EXCEPTION 'Authorized completed sale required'; END IF;
 SELECT * INTO p FROM public.agent_payouts WHERE id=p_payout AND deal_id=d.id AND brokerage_id=d.brokerage_id FOR UPDATE;
 IF NOT FOUND OR p.status<>'Paid' OR p.paid_date IS NULL OR p.ledger_id IS NULL THEN
 RAISE EXCEPTION 'Actual recorded agent payment required'; END IF;
 file_path:='rv-system/'||d.id::text||'/completion/commission-'||p.id::text||'.pdf';
 IF NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id='transaction-files' AND name=file_path) THEN
 RAISE EXCEPTION 'Generated statement missing from private storage'; END IF;
 SELECT id INTO doc_id FROM public.deal_documents WHERE deal_id=d.id AND path=file_path;
 IF doc_id IS NULL THEN
  INSERT INTO public.deal_documents(deal_id,name,path) VALUES(d.id,'Internal_Commission_Payable_Statement.pdf',file_path) RETURNING id INTO doc_id;
  INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values) VALUES(d.id,p_actor,'Commission statement automatically generated',jsonb_build_object('document_id',doc_id,'payout_id',p.id));
 END IF;
 INSERT INTO public.deal_requirements(deal_id,label,document_id,verified,rv_phase,rv_required)
 VALUES(d.id,'Internal commission payable statement (PDF)',doc_id,false,'completion',false)
 ON CONFLICT(deal_id,label) DO UPDATE SET document_id=excluded.document_id, verified=false,rv_phase='completion',rv_required=false,rv_waived=false,rv_waiver_reason='',rv_verified_by=NULL,rv_verified_at=NULL
 WHERE public.deal_requirements.document_id IS DISTINCT FROM excluded.document_id;
 RETURN doc_id;
END $$;
REVOKE ALL ON FUNCTION public.rv099_register_statement(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv099_register_statement(uuid,uuid,uuid) TO service_role;

