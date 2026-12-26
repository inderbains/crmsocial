-- Share one server-only authorization policy across lawyer preview/send and filing.
-- Requires 229. Do not add self-reviewer rows or grant access across brokerages.
BEGIN;
CREATE OR REPLACE FUNCTION public.rv230_can_prepare_closing(p_deal uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.deal_files d
   JOIN public.brokerage_members m ON m.user_id=p_actor AND m.brokerage_id=d.brokerage_id AND m.role='admin'
   JOIN public.brokerage_members o ON o.user_id=d.user_id AND o.brokerage_id=d.brokerage_id
  WHERE d.id=p_deal AND d.kind='Sale' AND d.rv_stage IN ('Sold','Completed') AND d.review_status='Approved'
   AND d.rv_deleted_at IS NULL AND (
    EXISTS(SELECT 1 FROM public.transaction_reviewers r WHERE r.admin_id=p_actor AND r.agent_id=d.user_id)
    OR (p_actor=d.user_id AND public.rv229_sole_admin_owner(d.user_id,d.brokerage_id))
   )
 )
$$;
REVOKE ALL ON FUNCTION public.rv230_can_prepare_closing(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv230_can_prepare_closing(uuid,uuid) TO service_role;
-- Patch only the old assigned-reviewer authorizations; keep payout, payment,
-- accepted-delivery, private-storage, digest and audit conditions unchanged.
DO $patch$
DECLARE def text; old_guard text; signature regprocedure; pattern text;
 replacement constant text := 'OR NOT public.rv230_can_prepare_closing(d.id,p_actor)';
BEGIN
 FOR signature, pattern IN SELECT * FROM (VALUES
 ('public.rv219_register_closing_pdf(uuid,uuid,text,text,text)'::regprocedure,
  'OR NOT EXISTS\(SELECT 1 FROM public\.brokerage_members m JOIN public\.brokerage_members o ON m\.brokerage_id=o\.brokerage_id[[:space:]]+JOIN public\.transaction_reviewers r ON r\.admin_id=m\.user_id AND r\.agent_id=o\.user_id[[:space:]]+WHERE m\.brokerage_id=d\.brokerage_id AND m\.user_id=p_actor AND m\.role=''admin'' AND o\.user_id=d\.user_id\)'),
 ('public.rv099_register_statement(uuid,uuid,uuid)'::regprocedure,
  'OR NOT EXISTS[[:space:]]+\(SELECT 1 FROM public\.brokerage_members m JOIN public\.brokerage_members o ON o\.brokerage_id=m\.brokerage_id[[:space:]]+JOIN public\.transaction_reviewers r ON r\.agent_id=o\.user_id AND r\.admin_id=m\.user_id[[:space:]]+WHERE m\.user_id=p_actor AND m\.role=''admin'' AND m\.brokerage_id=d\.brokerage_id AND o\.user_id=d\.user_id\)')
 ) AS x(signature,pattern) LOOP
  SELECT pg_get_functiondef(signature) INTO def;
  IF strpos(def,replacement)>0 THEN CONTINUE; END IF;
  old_guard:=substring(def FROM pattern);
  IF old_guard IS NULL OR length(def)-length(replace(def,old_guard,''))<>length(old_guard) THEN
   RAISE EXCEPTION 'Unexpected closing authorization in %; no changes applied',signature;
  END IF;
  EXECUTE replace(def,old_guard,replacement);
 END LOOP;
END $patch$;
COMMIT;
NOTIFY pgrst,'reload schema';
