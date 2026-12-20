-- Support the brokerage's verified sole administrator reviewing their own
-- submitted firm sale via the existing Back Office permissions. Keep all
-- document, financial detail, audit and row-level access controls.
BEGIN;
CREATE OR REPLACE FUNCTION public.rv229_sole_admin_owner(p_owner uuid,p_brokerage uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (
   SELECT 1 FROM public.brokerage_members m JOIN auth.users u ON u.id=m.user_id
   WHERE m.user_id=p_owner AND m.brokerage_id=p_brokerage AND m.role='admin'
    AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
    AND NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_owner AND a.status='Inactive')
 ) AND NOT EXISTS (
   SELECT 1 FROM public.brokerage_members m WHERE m.brokerage_id=p_brokerage
    AND m.role='admin' AND m.user_id<>p_owner
 )
$$;
REVOKE ALL ON FUNCTION public.rv229_sole_admin_owner(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
-- This invoker-visible check only evaluates the signed-in user's own authority.
CREATE OR REPLACE FUNCTION public.rv229_can_review_own_sale(p_owner uuid,p_brokerage uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_owner=auth.uid() AND public.rv228_can_queue_own_sale(p_owner,p_brokerage)
  AND public.can_review_deal(p_owner)
$$;
REVOKE ALL ON FUNCTION public.rv229_can_review_own_sale(uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.rv229_can_review_own_sale(uuid,uuid) TO authenticated;
-- Reuse the exact existing reviewer branch (including its protected-column check).
-- Do not give an ordinary owner reviewer authority, do not create self-links.
DO $patch$
DECLARE
 definition text;
 owner_guard text;
 review_guard constant text := ' and not (old.kind=''Sale'' and old.rv_stage=''Sold'' and old.review_status=''Submitted'' and new.review_status in (''Approved'',''Changes requested'') and public.rv229_can_review_own_sale(old.user_id,old.brokerage_id))';
 old_submit constant text := 'if not exists(select 1 from public.transaction_reviewers where agent_id=old.user_id) then raise exception ''No back-office admin assigned'';end if;';
 new_submit constant text := 'if not exists(select 1 from public.transaction_reviewers where agent_id=old.user_id) and not (old.kind=''Sale'' and old.rv_stage=''Sold'' and old.review_status=''Changes requested'' and public.rv229_can_review_own_sale(old.user_id,old.brokerage_id)) then raise exception ''No back-office admin assigned'';end if;';
BEGIN
 SELECT pg_get_functiondef('public.guard_deal_update()'::regprocedure) INTO definition;
 IF strpos(definition,review_guard)>0 AND strpos(definition,new_submit)>0 THEN RETURN; END IF;
 IF strpos(definition,'if public.rv_policy_user_uuid()=old.user_id then')>0 THEN
  owner_guard:='if public.rv_policy_user_uuid()=old.user_id';
 ELSE owner_guard:='if auth.uid()=old.user_id'; END IF;
 IF strpos(definition,owner_guard||' then')=0 OR strpos(definition,old_submit)=0
   OR strpos(definition,'Reviewers cannot alter agent details')=0
   OR strpos(definition,'not public.can_review_deal(old.user_id)')=0 THEN
  RAISE EXCEPTION 'Unexpected review guard; no changes applied';
 END IF;
 EXECUTE replace(replace(definition,owner_guard||' then',owner_guard||review_guard||' then'),old_submit,new_submit);
END $patch$;
CREATE OR REPLACE FUNCTION public.rv_tx_notice(d public.deal_files,target text,msg text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE sent integer; fallback_message text;
BEGIN
 INSERT INTO public.rv_transaction_notifications(deal_id,recipient_id,message)
 SELECT d.id,recipient,msg FROM (
  SELECT d.user_id recipient WHERE target='agent'
  UNION SELECT r.admin_id FROM public.transaction_reviewers r
  JOIN public.brokerage_members m ON m.user_id=r.admin_id AND m.brokerage_id=d.brokerage_id AND m.role='admin'
  WHERE r.agent_id=d.user_id AND target='office'
 ) s;
 GET DIAGNOSTICS sent=ROW_COUNT;
 IF sent=0 AND target='office' AND public.rv229_sole_admin_owner(d.user_id,d.brokerage_id) THEN
  fallback_message:=CASE WHEN msg IN ('Sale submitted — Sold','Firm sale submitted — verify subject removal')
   THEN 'Firm sale submitted — ready for Back Office review' ELSE msg END;
  INSERT INTO public.rv_transaction_notifications(deal_id,recipient_id,message)
   SELECT d.id,d.user_id,fallback_message WHERE NOT EXISTS (
    SELECT 1 FROM public.rv_transaction_notifications n WHERE n.deal_id=d.id
     AND n.recipient_id=d.user_id AND n.message=fallback_message AND n.created_at>=transaction_timestamp()
   );
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.rv_tx_notice(public.deal_files,text,text) FROM PUBLIC,anon,authenticated;
-- Keep normal reviewer messages; notify a sole admin of their own requested corrections too.
DO $patch$
DECLARE definition text; prior text;
 extra constant text := ' OR (new.kind=''Sale'' and new.rv_stage=''Sold'' and old.review_status=''Submitted'' and public.rv229_can_review_own_sale(new.user_id,new.brokerage_id))';
BEGIN
 SELECT pg_get_functiondef('public.rv_tx_notify_trigger()'::regprocedure) INTO definition;
 IF strpos(definition,extra)>0 THEN RETURN; END IF;
 IF strpos(definition,'auth.uid()<>new.user_id')>0 THEN prior:='auth.uid()<>new.user_id';
 ELSE prior:='public.rv_policy_user_uuid()<>new.user_id'; END IF;
 IF strpos(definition,prior)=0 THEN RAISE EXCEPTION 'Unexpected notification trigger; no changes applied'; END IF;
 EXECUTE replace(definition,prior,'('||prior||extra||')');
END $patch$;
-- Recover missed in-app firm-sale notices without changing any deal status.
INSERT INTO public.rv_transaction_notifications(deal_id,recipient_id,message)
SELECT d.id,d.user_id,'Firm sale submitted — ready for Back Office review'
FROM public.deal_files d
WHERE d.kind='Sale' AND d.rv_stage='Sold' AND d.review_status='Submitted' AND d.rv_deleted_at IS NULL
 AND public.rv229_sole_admin_owner(d.user_id,d.brokerage_id)
 AND NOT EXISTS(SELECT 1 FROM public.rv_transaction_notifications n WHERE n.deal_id=d.id AND n.recipient_id=d.user_id
   AND n.message IN ('Sale submitted — Sold','Firm sale submitted — verify subject removal','Firm sale submitted — ready for Back Office review'));
COMMIT;
