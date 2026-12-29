-- Run ONLY in a fresh disposable PostgreSQL database as the fixture owner.
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA rv_platform_private;
CREATE SCHEMA rv_registration_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated,anon;
CREATE FUNCTION public.rv_platform_email_verified() RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT auth.uid()='25000000-0000-4000-8000-000000000003'::uuid AND current_setting('rv250.verified',true)='yes'
$$;
CREATE TABLE public.deal_files(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users,kind text,address text,rv_stage text,rv_deleted_at timestamptz,deposit_amount numeric,rv105_received_on date,deposit_due_date date,rv215_direct_entry boolean,subject_date date,completion_date date,possession_date date);
CREATE TABLE public.deal_requirements(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),deal_id uuid REFERENCES public.deal_files,rv_required boolean,rv_waived boolean,document_id uuid,rv_phase text);
-- Deliberately broad source reads simulate a brokerage administrator; the RPC must still filter own files.
GRANT SELECT ON public.deal_files,public.deal_requirements TO authenticated;
CREATE TABLE rv_registration_private.trial_requests(started_at timestamptz,ends_at timestamptz);
CREATE TABLE rv_platform_private.plan_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid());
CREATE TABLE rv_platform_private.saas_test_events(event_id text PRIMARY KEY);
INSERT INTO auth.users VALUES ('25000000-0000-4000-8000-000000000001'),('25000000-0000-4000-8000-000000000002'),('25000000-0000-4000-8000-000000000003');
INSERT INTO public.deal_files VALUES
 ('25000000-0000-4000-8000-000000000010','25000000-0000-4000-8000-000000000001','Sale','Own accepted','Accepted offer',NULL,1000,NULL,current_date+1,false,current_date+3,current_date+14,current_date+15),
 ('25000000-0000-4000-8000-000000000011','25000000-0000-4000-8000-000000000002','Sale','Other brokerage','Sold',NULL,1000,NULL,current_date+1,false,NULL,current_date+2,current_date+3),
 ('25000000-0000-4000-8000-000000000012','25000000-0000-4000-8000-000000000001','Sale','Own sold','Sold',NULL,1000,current_date-1,current_date-2,false,current_date-1,current_date+4,current_date+5),
 ('25000000-0000-4000-8000-000000000013','25000000-0000-4000-8000-000000000001','Sale','Own archived','Archived',NULL,1000,NULL,current_date-4,false,NULL,current_date-3,current_date-2),
 ('25000000-0000-4000-8000-000000000014','25000000-0000-4000-8000-000000000001','Sale','Direct sold draft','Accepted offer',NULL,1000,NULL,current_date+5,true,current_date+6,current_date+7,current_date+8);
INSERT INTO public.deal_requirements(deal_id,rv_required,rv_waived,document_id,rv_phase) VALUES
 ('25000000-0000-4000-8000-000000000010',true,false,NULL,'offer'),
 ('25000000-0000-4000-8000-000000000010',true,true,NULL,'offer'),
 ('25000000-0000-4000-8000-000000000010',true,false,NULL,'firm'),
 ('25000000-0000-4000-8000-000000000010',true,false,gen_random_uuid(),'offer'),
 ('25000000-0000-4000-8000-000000000014',true,false,NULL,'firm');
INSERT INTO rv_registration_private.trial_requests VALUES (now()-interval '1 day',now()+interval '29 days'),(now()-interval '40 days',now()-interval '10 days');
