-- Keep reviewed closing packet bytes out of the PostgREST delivery insert and audit trigger.
-- No client access: the assigned administrator is checked by both server endpoints.
BEGIN;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('rv-closing-mail-packets','rv-closing-mail-packets',false,15728640,ARRAY['application/json'])
ON CONFLICT (id) DO UPDATE SET public=false,file_size_limit=EXCLUDED.file_size_limit,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS rv217_private_closing_packets ON storage.objects;
CREATE POLICY rv217_private_closing_packets ON storage.objects AS RESTRICTIVE FOR ALL
TO anon, authenticated
USING (bucket_id <> 'rv-closing-mail-packets')
WITH CHECK (bucket_id <> 'rv-closing-mail-packets');
COMMIT;
SELECT 'PASS - private closing packet storage installed' AS result;
