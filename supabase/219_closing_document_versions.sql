-- Run after 218, on staging first. Accepted closing emails are not rewritten.
BEGIN;
CREATE TABLE IF NOT EXISTS public.rv219_closing_pdf_versions (
 deal_id uuid NOT NULL REFERENCES public.deal_files(id),
 side text NOT NULL CHECK (side IN ('buyer','seller')),
 kind text NOT NULL CHECK (kind IN ('cir','letter')),
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 version integer NOT NULL CHECK (version>0),
 document_id uuid NOT NULL UNIQUE REFERENCES public.deal_documents(id),
 PRIMARY KEY(deal_id,side,kind,digest),
 UNIQUE(deal_id,side,kind,version)
);
ALTER TABLE public.rv219_closing_pdf_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv219_closing_pdf_versions FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.rv219_register_closing_pdf(p_deal uuid,p_actor uuid,p_request text,p_kind text,p_digest text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; delivery public.closing_deliveries; file_path text; title text; doc uuid; v integer;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR d.kind<>'Sale' OR d.rv_stage NOT IN ('Sold','Completed') OR d.review_status<>'Approved' OR d.rv_deleted_at IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM public.brokerage_members m JOIN public.brokerage_members o ON m.brokerage_id=o.brokerage_id
 JOIN public.transaction_reviewers r ON r.admin_id=m.user_id AND r.agent_id=o.user_id
 WHERE m.brokerage_id=d.brokerage_id AND m.user_id=p_actor AND m.role='admin' AND o.user_id=d.user_id)
 THEN RAISE EXCEPTION 'Authorized approved sale required'; END IF;
 SELECT * INTO delivery FROM public.closing_deliveries WHERE request_key=p_request AND deal_id=d.id AND brokerage_id=d.brokerage_id AND status='accepted' AND created_by=p_actor;
 IF NOT FOUND OR delivery.side NOT IN ('buyer','seller') OR p_kind NOT IN ('cir','letter') OR p_digest !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Accepted reviewed packet required'; END IF;
 file_path:='rv-system/'||d.id||'/closing/'||delivery.side||'/'||p_kind||'/'||p_digest||'.pdf';
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='transaction-files' AND name=file_path) THEN RAISE EXCEPTION 'Generated PDF missing'; END IF;
 SELECT document_id INTO doc FROM public.rv219_closing_pdf_versions WHERE deal_id=d.id AND side=delivery.side AND kind=p_kind AND digest=p_digest;
 IF doc IS NOT NULL THEN RETURN doc; END IF;
 SELECT coalesce(max(version),0)+1 INTO v FROM public.rv219_closing_pdf_versions WHERE deal_id=d.id AND side=delivery.side AND kind=p_kind;
 title:=CASE WHEN p_kind='cir' THEN 'Commission Instruction Report' ELSE 'Letter to Complete' END||' - '||initcap(delivery.side)||' - V'||v||'.pdf';
 INSERT INTO public.deal_documents(deal_id,name,path) VALUES(d.id,title,file_path) RETURNING id INTO doc;
 INSERT INTO public.rv219_closing_pdf_versions(deal_id,side,kind,digest,version,document_id) VALUES(d.id,delivery.side,p_kind,p_digest,v,doc);
 -- Retain earlier files; the optional CIR checklist points at the newest issued version.
 IF p_kind='cir' THEN
  INSERT INTO public.deal_requirements(deal_id,label,document_id,verified,rv_phase,rv_required)
  VALUES(d.id,'Commission Instruction Report — CIR (PDF)',doc,false,'completion',false)
  ON CONFLICT(deal_id,label) DO UPDATE SET document_id=EXCLUDED.document_id,verified=false,rv_waived=false,rv_waiver_reason='',rv_verified_by=NULL,rv_verified_at=NULL;
 END IF;
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values)
 VALUES(d.id,p_actor,'Accepted closing PDF filed',jsonb_build_object('document_id',doc,'side',delivery.side,'recipient',delivery.recipient_email,'version',v,'request_key',p_request));
 RETURN doc;
END $$;
REVOKE ALL ON FUNCTION public.rv219_register_closing_pdf(uuid,uuid,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv219_register_closing_pdf(uuid,uuid,text,text,text) TO service_role;
COMMIT;
