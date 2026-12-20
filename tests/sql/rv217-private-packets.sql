DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='rv-closing-mail-packets' AND public=false AND file_size_limit=15728640 AND allowed_mime_types=ARRAY['application/json']) THEN RAISE EXCEPTION 'Private bucket not installed'; END IF;
END $$;
SET ROLE authenticated;
DO $$ BEGIN
 IF (SELECT count(*) FROM storage.objects)<>1 THEN RAISE EXCEPTION 'Storage privacy or existing access regression'; END IF;
 BEGIN
  INSERT INTO storage.objects VALUES ('private-write','rv-closing-mail-packets');
  RAISE EXCEPTION 'Private write allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
  UPDATE storage.objects SET bucket_id='rv-closing-mail-packets' WHERE id='ordinary';
  RAISE EXCEPTION 'Private move allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
RESET ROLE;
SET ROLE anon;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='rv-closing-mail-packets') THEN RAISE EXCEPTION 'Anonymous read allowed'; END IF;
END $$;
RESET ROLE;
SELECT 'PASS - reviewed packets isolated from client roles' AS result;
