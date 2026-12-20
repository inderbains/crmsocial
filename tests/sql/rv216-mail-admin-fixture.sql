-- Isolated PostgreSQL database. Roles are shared with other CI databases.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
END $$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email_confirmed_at timestamptz,banned_until timestamptz);
CREATE TABLE public.brokerages(id uuid PRIMARY KEY);
CREATE TABLE public.brokerage_members(user_id uuid PRIMARY KEY REFERENCES auth.users(id),brokerage_id uuid NOT NULL REFERENCES public.brokerages(id),role text NOT NULL);
CREATE TABLE public.office_agents(user_id uuid, status text NOT NULL);
GRANT SELECT ON public.brokerage_members,public.office_agents TO service_role;
-- Intentionally leave auth.users private; the app's actor is verified separately.
INSERT INTO public.brokerages VALUES ('21610000-0000-4000-8000-000000000001'),('21610000-0000-4000-8000-000000000002');
INSERT INTO auth.users VALUES
 ('21600000-0000-4000-8000-000000000001',now(),NULL),
 ('21600000-0000-4000-8000-000000000002',NULL,NULL),
 ('21600000-0000-4000-8000-000000000003',now(),now()+interval '1 day'),
 ('21600000-0000-4000-8000-000000000004',now(),NULL),
 ('21600000-0000-4000-8000-000000000005',now(),NULL),
 ('21600000-0000-4000-8000-000000000006',now(),now()-interval '1 day'),
 ('21600000-0000-4000-8000-000000000007',now(),NULL);
INSERT INTO public.brokerage_members VALUES
 ('21600000-0000-4000-8000-000000000001','21610000-0000-4000-8000-000000000001','admin'),
 ('21600000-0000-4000-8000-000000000002','21610000-0000-4000-8000-000000000001','admin'),
 ('21600000-0000-4000-8000-000000000003','21610000-0000-4000-8000-000000000001','admin'),
 ('21600000-0000-4000-8000-000000000004','21610000-0000-4000-8000-000000000001','admin'),
 ('21600000-0000-4000-8000-000000000005','21610000-0000-4000-8000-000000000001','agent'),
 ('21600000-0000-4000-8000-000000000006','21610000-0000-4000-8000-000000000001','admin');
INSERT INTO public.office_agents VALUES ('21600000-0000-4000-8000-000000000004','Inactive');
