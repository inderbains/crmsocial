-- RealVolt 215: publish complete Accepted Offers to the assigned Back Office reviewer.
-- Requires 056, 063, 066 and 142. Run on staging first after a backup.
-- Accepted Offer is informational; the existing firm-sale approval workflow is unchanged.
BEGIN;

-- Persist the original entry choice. A Direct Sold draft must not send an
-- Accepted Offer notice while its commission/lawyer package is being prepared.
ALTER TABLE public.deal_files ADD COLUMN IF NOT EXISTS rv215_direct_entry boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION public.rv215_guard_direct_entry()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.rv215_direct_entry IS DISTINCT FROM OLD.rv215_direct_entry THEN
  RAISE EXCEPTION 'The original sale entry type cannot be changed';
 END IF;
 IF NEW.rv215_direct_entry AND NEW.kind<>'Sale' THEN
  RAISE EXCEPTION 'Direct Sold is only available for new sales';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS rv215_guard_direct_entry ON public.deal_files;
CREATE TRIGGER rv215_guard_direct_entry BEFORE INSERT OR UPDATE OF rv215_direct_entry ON public.deal_files
 FOR EACH ROW EXECUTE FUNCTION public.rv215_guard_direct_entry();
REVOKE ALL ON FUNCTION public.rv215_guard_direct_entry() FROM PUBLIC, anon, authenticated;

-- Private marker: a Draft-tagged sale is an office record only after the required
-- offer documents have actually been linked. Clients cannot create/edit markers.
CREATE TABLE IF NOT EXISTS public.rv215_shared_offers (
 deal_id uuid PRIMARY KEY REFERENCES public.deal_files(id) ON DELETE CASCADE,
 shared_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv215_shared_offers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv215_shared_offers FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.rv215_shared_offer_visible(p_deal uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (
  SELECT 1 FROM public.rv215_shared_offers s
  JOIN public.deal_files d ON d.id=s.deal_id
  WHERE d.id=p_deal AND d.kind='Sale' AND d.rv_deleted_at IS NULL
    AND d.review_status='Draft' AND d.rv_stage IN ('Accepted offer','Collapsed')
    AND d.brokerage_id=public.current_brokerage()
    AND public.is_brokerage_admin(d.brokerage_id)
    AND public.can_review_deal(d.user_id)
 );
$$;
REVOKE ALL ON FUNCTION public.rv215_shared_offer_visible(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rv215_shared_offer_visible(uuid) TO authenticated;

-- Preserve the original tenant and reviewer restrictions. Only the explicit
-- shared-offer marker expands READ access; never UPDATE/DELETE access.
DROP POLICY IF EXISTS deal_read ON public.deal_files;
CREATE POLICY deal_read ON public.deal_files FOR SELECT TO authenticated USING (
 (user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id)
     AND (review_status IN ('Submitted','Approved','Changes requested')
          OR public.rv215_shared_offer_visible(id)))
);
DROP POLICY IF EXISTS rv083_deal_boundary ON public.deal_files;
CREATE POLICY rv083_deal_boundary ON public.deal_files AS RESTRICTIVE FOR SELECT TO public USING (
 (user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id)
     AND (review_status IN ('Submitted','Approved','Changes requested')
          OR public.rv215_shared_offer_visible(id)))
);
-- Reinstate the unchanged 142 write restrictions as separate policies.
DROP POLICY IF EXISTS rv215_deal_insert_boundary ON public.deal_files;
CREATE POLICY rv215_deal_insert_boundary ON public.deal_files AS RESTRICTIVE FOR INSERT TO public
 WITH CHECK ((user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')));
DROP POLICY IF EXISTS rv215_deal_update_boundary ON public.deal_files;
CREATE POLICY rv215_deal_update_boundary ON public.deal_files AS RESTRICTIVE FOR UPDATE TO public
 USING ((user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')))
 WITH CHECK ((user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')));
DROP POLICY IF EXISTS rv215_deal_delete_boundary ON public.deal_files;
CREATE POLICY rv215_deal_delete_boundary ON public.deal_files AS RESTRICTIVE FOR DELETE TO public
 USING ((user_id=(SELECT auth.uid()) AND (brokerage_id IS NULL OR brokerage_id=public.current_brokerage()))
 OR (brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
     AND public.can_review_deal(user_id) AND review_status IN ('Submitted','Approved','Changes requested')));

-- Called only by the trusted completion trigger or the migration backfill.
-- A row lock serializes repeated links; no duplicate notification on retry.
CREATE OR REPLACE FUNCTION public.rv215_share_completed_offer(p_deal uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.deal_files; marker uuid;
BEGIN
 SELECT * INTO d FROM public.deal_files WHERE id=p_deal FOR UPDATE;
 IF NOT FOUND OR d.brokerage_id IS NULL OR d.rv_deleted_at IS NOT NULL
    OR d.kind<>'Sale' OR d.rv215_direct_entry OR d.rv_stage IS DISTINCT FROM 'Accepted offer'
    OR d.review_status<>'Draft' OR d.representation NOT IN ('listing','selling')
 THEN RETURN; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.brokerage_members m
               WHERE m.user_id=d.user_id AND m.brokerage_id=d.brokerage_id) THEN RETURN; END IF;
 -- The four baseline forms are mandatory (even if a template was accidentally disabled).
 -- Also require any additional active, mandatory offer template for the agent's side.
 IF EXISTS (
  SELECT 1 FROM (
   SELECT unnest(ARRAY['Signed purchase and sale contract','Commission disclosure',
      'Disclosure of services / representation',
      CASE WHEN d.representation='listing' THEN 'FINTRAC identity verification — seller(s)'
           ELSE 'FINTRAC identity verification — buyer(s)' END]) AS label
   UNION
   SELECT t.label FROM public.rv_compliance_templates t
    WHERE t.brokerage_id=d.brokerage_id AND t.kind='Sale' AND t.phase='offer'
     AND t.required AND t.active AND t.representation IN ('any',d.representation)
  ) req
  WHERE NOT EXISTS(
   SELECT 1 FROM public.deal_requirements r
   JOIN public.deal_documents f ON f.id=r.document_id AND f.deal_id=r.deal_id
   JOIN storage.objects o ON o.bucket_id='transaction-files' AND o.name=f.path
   WHERE r.deal_id=d.id AND r.label=req.label AND r.rv_phase='offer'
    AND r.rv_required AND split_part(f.path,'/',1)=d.user_id::text
    AND split_part(f.path,'/',2)=d.id::text
  )
 ) THEN RETURN; END IF;

 INSERT INTO public.rv215_shared_offers(deal_id) VALUES(d.id)
 ON CONFLICT(deal_id) DO NOTHING RETURNING deal_id INTO marker;
 IF marker IS NULL THEN RETURN; END IF;

 -- Preserve existing historical notices. Insert one completion notice for the
 -- assigned, currently authorized reviewer if it was not already recorded by 063.
 INSERT INTO public.rv_transaction_notifications(deal_id,recipient_id,message)
 SELECT d.id,r.admin_id,'Accepted offer documents complete — pending firm sale'
 FROM public.transaction_reviewers r
 JOIN public.brokerage_members m ON m.user_id=r.admin_id
  AND m.brokerage_id=d.brokerage_id AND m.role='admin'
 WHERE r.agent_id=d.user_id
  AND NOT EXISTS(SELECT 1 FROM public.rv_transaction_notifications n
    WHERE n.deal_id=d.id AND n.recipient_id=r.admin_id
      AND n.message='Accepted offer documents complete — pending firm sale');
END;
$$;
REVOKE ALL ON FUNCTION public.rv215_share_completed_offer(uuid) FROM PUBLIC, anon, authenticated;

-- The old INSERT notification fires before uploads finish. Retire it and publish
-- through the existing 063 completion trigger instead, atomically with the final link.
DROP TRIGGER IF EXISTS rv056_notify_new_accepted_offer ON public.deal_files;
CREATE OR REPLACE FUNCTION public.rv063_offer_documents_complete()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.rv_phase='offer' AND NEW.rv_required AND NEW.document_id IS NOT NULL THEN
  PERFORM public.rv215_share_completed_offer(NEW.deal_id);
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.rv063_offer_documents_complete() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS rv063_offer_documents_complete ON public.deal_requirements;
CREATE TRIGGER rv063_offer_documents_complete
 AFTER INSERT OR UPDATE OF document_id ON public.deal_requirements
 FOR EACH ROW EXECUTE FUNCTION public.rv063_offer_documents_complete();

-- Backfill already saved offers, including the user's existing test transaction.
-- Incomplete files remain private. No review state, financial data or documents change.
SELECT public.rv215_share_completed_offer(d.id)
FROM public.deal_files d
WHERE d.kind='Sale' AND d.rv_stage='Accepted offer' AND d.review_status='Draft'
 AND d.rv_deleted_at IS NULL;

COMMIT;
