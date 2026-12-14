BEGIN;
SET LOCAL lock_timeout='5s';
CREATE TABLE public.rv182f_inbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 identity_id uuid NOT NULL REFERENCES public.rv_managed_sender_identities(id) ON DELETE CASCADE,
 provider_id uuid NOT NULL,
 recipient text NOT NULL,
 sender text NOT NULL,
 subject text NOT NULL,
 body text NOT NULL,
 attachment_count integer NOT NULL DEFAULT 0 CHECK(attachment_count>=0),
 received_at timestamptz NOT NULL DEFAULT now(),
 read_at timestamptz,
 trashed boolean NOT NULL DEFAULT false,
 UNIQUE(identity_id,provider_id)
);
CREATE INDEX rv182f_inbox_owner_time ON public.rv182f_inbox(user_id,received_at DESC);
CREATE TABLE public.rv182f_drafts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 recipient text NOT NULL DEFAULT '', subject text NOT NULL DEFAULT '', body text NOT NULL DEFAULT '',
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rv182f_drafts_owner_time ON public.rv182f_drafts(user_id,updated_at DESC);
ALTER TABLE public.rv182f_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rv182f_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182f_inbox,public.rv182f_drafts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.rv182f_inbox,public.rv182f_drafts TO service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.rv182f_inbox','SELECT') OR has_table_privilege('anon','public.rv182f_drafts','SELECT') THEN RAISE EXCEPTION 'Unexpected mailbox privileges'; END IF;
END $$;
CREATE TABLE public.rv182f_domains (
 brokerage_id uuid PRIMARY KEY REFERENCES public.brokerages(id) ON DELETE CASCADE,
 domain text NOT NULL UNIQUE CHECK(domain=lower(domain) AND length(domain)<=253 AND domain <> 'realvolt.ca' AND domain NOT LIKE '%.realvolt.ca'),
 ownership_token text NOT NULL,
 provider_id uuid UNIQUE,
 state text NOT NULL DEFAULT 'ownership_pending' CHECK(state IN ('ownership_pending','creating','registered','verified','review_required')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv182f_domains ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182f_domains FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.rv182f_domains TO service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.rv182f_domains','SELECT') OR has_table_privilege('anon','public.rv182f_domains','INSERT') THEN RAISE EXCEPTION 'Unexpected domain permissions'; END IF;
END $$;
COMMIT;
SELECT 'PASS - private mailbox and domain registry installed' AS result;
