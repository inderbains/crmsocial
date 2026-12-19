-- Allocate one file number only for a fully signed request entering final PDF
-- generation. A failed finalization or concurrent retry keeps the same number.
BEGIN;
ALTER TABLE public.sign_envelopes ADD COLUMN IF NOT EXISTS document_number text;
CREATE UNIQUE INDEX IF NOT EXISTS rv210_document_number_unique ON public.sign_envelopes(document_number) WHERE document_number IS NOT NULL;
CREATE SEQUENCE IF NOT EXISTS public.rv210_document_number_seq AS bigint MINVALUE 1 MAXVALUE 999999999999 START WITH 1 NO CYCLE;
REVOKE ALL ON SEQUENCE public.rv210_document_number_seq FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rv210_guard_document_number()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.document_number IS NOT NULL THEN RAISE EXCEPTION 'Document number is assigned by SignVolt'; END IF;
 ELSIF OLD.document_number IS NOT NULL THEN
  IF NEW.document_number IS DISTINCT FROM OLD.document_number THEN RAISE EXCEPTION 'SignVolt document numbers are immutable'; END IF;
 ELSIF NEW.document_number IS NOT NULL THEN
  IF current_user IN ('anon','authenticated','service_role')
     OR OLD.status<>'Completing' OR NEW.status<>'Completing'
     OR NEW.document_number !~ '^SV-[0-9]{12}$'
     OR NOT EXISTS(SELECT 1 FROM public.sign_recipients WHERE envelope_id=OLD.id)
     OR EXISTS(SELECT 1 FROM public.sign_recipients WHERE envelope_id=OLD.id AND status<>'Signed')
  THEN RAISE EXCEPTION 'Document number is assigned only during server finalization'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.rv210_guard_document_number() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS rv210_guard_document_number ON public.sign_envelopes;
CREATE TRIGGER rv210_guard_document_number BEFORE INSERT OR UPDATE OF document_number ON public.sign_envelopes
 FOR EACH ROW EXECUTE FUNCTION public.rv210_guard_document_number();

CREATE OR REPLACE FUNCTION public.rv210_reserve_document_number(p_envelope uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE e public.sign_envelopes; allocated text;
BEGIN
 SELECT * INTO e FROM public.sign_envelopes WHERE id=p_envelope FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Signing request unavailable'; END IF;
 IF e.document_number IS NOT NULL THEN RETURN e.document_number; END IF;
 -- Never retrofit already completed files: their PDFs and hashes are permanent.
 IF e.status<>'Completing' OR e.completed_at IS NULL
    OR NOT EXISTS(SELECT 1 FROM public.sign_recipients WHERE envelope_id=e.id)
    OR EXISTS(SELECT 1 FROM public.sign_recipients WHERE envelope_id=e.id AND status<>'Signed') THEN
  RAISE EXCEPTION 'All signatures must be recorded before assigning a document number';
 END IF;
 allocated:='SV-'||lpad(nextval('public.rv210_document_number_seq'::regclass)::text,12,'0');
 UPDATE public.sign_envelopes SET document_number=allocated WHERE id=e.id;
 RETURN allocated;
END $$;
REVOKE ALL ON FUNCTION public.rv210_reserve_document_number(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv210_reserve_document_number(uuid) TO service_role;
COMMIT;
