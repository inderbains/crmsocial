-- Optional private evidence for existing bank ledger entries; no new money posted.
BEGIN;
CREATE TABLE IF NOT EXISTS public.rv222_bank_evidence(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ledger_id uuid NOT NULL REFERENCES public.office_ledger(id),
 brokerage_id uuid NOT NULL REFERENCES public.brokerages(id),
 account_id uuid NOT NULL REFERENCES public.office_bank_accounts(id),
 file_name text NOT NULL CHECK(length(file_name) BETWEEN 1 AND 200),
 storage_path text NOT NULL UNIQUE,
 created_by uuid NOT NULL REFERENCES auth.users(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv222_bank_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv222_bank_evidence FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON public.rv222_bank_evidence TO authenticated;
DROP POLICY IF EXISTS rv222_evidence_read ON public.rv222_bank_evidence;
CREATE POLICY rv222_evidence_read ON public.rv222_bank_evidence FOR SELECT TO authenticated USING(brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('rv-bank-evidence','rv-bank-evidence',false,10485760,ARRAY['application/pdf','image/png','image/jpeg'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
-- Parse prefix by text, never cast untrusted path parts to UUID.
CREATE OR REPLACE FUNCTION public.rv222_evidence_path_allowed(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.office_ledger l WHERE l.brokerage_id=public.current_brokerage()
 AND public.is_brokerage_admin(l.brokerage_id) AND split_part(p_name,'/',1)=l.brokerage_id::text
 AND split_part(p_name,'/',2)=l.account_id::text AND split_part(p_name,'/',3)=l.id::text
 AND split_part(p_name,'/',4)<>'' AND split_part(p_name,'/',5)='')
$$;
REVOKE ALL ON FUNCTION public.rv222_evidence_path_allowed(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.rv222_evidence_path_allowed(text) TO authenticated,anon;
DROP POLICY IF EXISTS rv222_storage_boundary ON storage.objects;
CREATE POLICY rv222_storage_boundary ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated
USING(bucket_id<>'rv-bank-evidence' OR (auth.uid() IS NOT NULL AND public.rv222_evidence_path_allowed(name)))
WITH CHECK(bucket_id<>'rv-bank-evidence' OR (auth.uid() IS NOT NULL AND public.rv222_evidence_path_allowed(name)));
DROP POLICY IF EXISTS rv222_storage_add ON storage.objects;
CREATE POLICY rv222_storage_add ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='rv-bank-evidence' AND public.rv222_evidence_path_allowed(name));
DROP POLICY IF EXISTS rv222_storage_read ON storage.objects;
CREATE POLICY rv222_storage_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='rv-bank-evidence' AND public.rv222_evidence_path_allowed(name));
DROP POLICY IF EXISTS rv222_storage_no_overwrite ON storage.objects;
CREATE POLICY rv222_storage_no_overwrite ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated USING(bucket_id<>'rv-bank-evidence') WITH CHECK(bucket_id<>'rv-bank-evidence');
DROP POLICY IF EXISTS rv222_storage_no_delete ON storage.objects;
CREATE POLICY rv222_storage_no_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated USING(bucket_id<>'rv-bank-evidence');
DROP POLICY IF EXISTS rv222_evidence_add ON public.rv222_bank_evidence;
CREATE POLICY rv222_evidence_add ON public.rv222_bank_evidence FOR INSERT TO authenticated WITH CHECK(
 created_by=auth.uid() AND brokerage_id=public.current_brokerage() AND public.is_brokerage_admin(brokerage_id)
 AND public.rv222_evidence_path_allowed(storage_path)
 AND EXISTS(SELECT 1 FROM public.office_ledger l WHERE l.id=ledger_id AND l.account_id=rv222_bank_evidence.account_id AND l.brokerage_id=rv222_bank_evidence.brokerage_id
 AND split_part(storage_path,'/',3)=l.id::text)
 AND EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='rv-bank-evidence' AND o.name=storage_path)
);
DROP TRIGGER IF EXISTS rv222_evidence_audit ON public.rv222_bank_evidence;
CREATE TRIGGER rv222_evidence_audit AFTER INSERT ON public.rv222_bank_evidence FOR EACH ROW EXECUTE FUNCTION public.audit_office_change();
COMMIT;
