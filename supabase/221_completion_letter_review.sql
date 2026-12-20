-- A reviewer can confirm actual legal completion and verify the actual retained
-- lawyer letter in a single atomic step. No bypass of existing lifecycle guards.
BEGIN;
CREATE OR REPLACE FUNCTION public.rv221_complete_with_review(p_deal uuid,p_date date,p_document uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; f public.deal_documents;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR auth.uid() IS NULL OR d.brokerage_id IS DISTINCT FROM public.current_brokerage()
 OR NOT public.is_brokerage_admin(d.brokerage_id) OR NOT public.can_review_deal(d.user_id) OR d.rv_deleted_at IS NOT NULL THEN RAISE EXCEPTION 'Assigned brokerage reviewer required'; END IF;
 SELECT * INTO f FROM public.deal_documents WHERE id=p_document AND deal_id=d.id;
 IF NOT FOUND OR f.name !~* '\.pdf$' OR f.name ~* '^(Letter[_ .-]*to[_ .-]*Complete|Commission[_ .-]*Instruction|Internal[_ .-]*Commission|Brokerage[_ .-]*Completion)'
 OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='transaction-files' AND name=f.path)
 THEN RAISE EXCEPTION 'Select the actual received lawyer completion letter PDF, not a generated closing instruction'; END IF;
 PERFORM public.rv_tx_action(p_deal,'complete',p_date,p_document,'Reviewer confirmed received letter');
 INSERT INTO public.deal_requirements(deal_id,label,document_id,verified,rv_phase,rv_required)
 VALUES(d.id,'Lawyer completion letter',p_document,true,'completion',true)
 ON CONFLICT(deal_id,label) DO UPDATE SET document_id=EXCLUDED.document_id,verified=true,rv_waived=false,rv_waiver_reason='';
 INSERT INTO public.transaction_audit_events(deal_id,actor_id,action,new_values) VALUES(d.id,auth.uid(),'Lawyer completion letter reviewed',jsonb_build_object('document_id',p_document));
END $$;
REVOKE ALL ON FUNCTION public.rv221_complete_with_review(uuid,date,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv221_complete_with_review(uuid,date,uuid) TO authenticated;
COMMIT;
