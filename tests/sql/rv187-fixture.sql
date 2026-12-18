-- Isolated CI fixture, never run on production. Real 092/186/187 routines are loaded afterward.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE SCHEMA rv_platform_private;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz,raw_app_meta_data jsonb DEFAULT '{}');
CREATE TABLE auth.identities(user_id uuid,provider text,provider_id text,identity_data jsonb);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TABLE public.brokerages(id uuid PRIMARY KEY,name text NOT NULL);
CREATE TABLE public.brokerage_members(user_id uuid PRIMARY KEY,brokerage_id uuid REFERENCES public.brokerages(id),role text NOT NULL);
CREATE TABLE public.office_agents(
 id uuid PRIMARY KEY,brokerage_id uuid NOT NULL REFERENCES public.brokerages(id),user_id uuid UNIQUE,
 full_name text NOT NULL,email text NOT NULL,phone text NOT NULL DEFAULT '',license_number text NOT NULL DEFAULT '',
 agent_split numeric NOT NULL DEFAULT 80,monthly_office_fee numeric NOT NULL DEFAULT 100,monthly_software_fee numeric NOT NULL DEFAULT 49,
 monthly_board_fee numeric NOT NULL DEFAULT 0,fee_gst_rate numeric NOT NULL DEFAULT 5,commission_gst_rate numeric NOT NULL DEFAULT 5,
 billing_method text NOT NULL DEFAULT 'Credit card',start_date date NOT NULL DEFAULT current_date,
 status text NOT NULL DEFAULT 'Invited',invitation_expires_at timestamptz DEFAULT now()+interval '14 days',accepted_at timestamptz,
 reviewer_id uuid NOT NULL);
CREATE TABLE public.transaction_reviewers(agent_id uuid PRIMARY KEY,admin_id uuid);
CREATE TABLE public.agent_workspace_profiles(user_id uuid PRIMARY KEY,full_name text);
CREATE TABLE rv_platform_private.admins(user_id uuid);
CREATE TABLE rv_platform_private.account_reviews(user_id uuid);
CREATE FUNCTION public.is_brokerage_admin(b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.brokerage_members WHERE user_id=auth.uid() AND brokerage_id=b AND role='admin') $$;
CREATE FUNCTION rv_platform_private.invite_identity_ok_092(u uuid,p uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND raw_app_meta_data->>'rv_invite_profile'=p::text) $$;
CREATE FUNCTION public.rv_brokerage_eligible_093(p_email text) RETURNS boolean LANGUAGE sql AS $$ SELECT false $$;
CREATE FUNCTION public.rv_register_brokerage_091(p_name text,p_admin_name text,p_expected_email text) RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$;
-- Baseline function signature is replaced by the real 092c script.
INSERT INTO public.brokerages VALUES('10000000-0000-4000-8000-000000000001','Orange Realty'),('10000000-0000-4000-8000-000000000002','Other Realty');
INSERT INTO auth.users(id,email,email_confirmed_at,raw_app_meta_data) VALUES
 ('20000000-0000-4000-8000-000000000001','admin-a@example.test',now(),'{}'),
 ('20000000-0000-4000-8000-000000000002','admin-b@example.test',now(),'{}'),
 ('20000000-0000-4000-8000-000000000003','agent-a@example.test',now(),'{"rv_invite_profile":"30000000-0000-4000-8000-000000000001"}'),
 ('20000000-0000-4000-8000-000000000004','agent-b@example.test',now(),'{"rv_invite_profile":"30000000-0000-4000-8000-000000000002"}');
INSERT INTO public.brokerage_members VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','admin'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','admin');
INSERT INTO public.office_agents(id,brokerage_id,full_name,email,reviewer_id) VALUES
 ('30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','Agent A','agent-a@example.test','20000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000002','Agent B','agent-b@example.test','20000000-0000-4000-8000-000000000002');
INSERT INTO auth.identities VALUES
 ('20000000-0000-4000-8000-000000000003','custom:clerk-realvolt','user_AgentA','{"sub":"user_AgentA","email_verified":true,"email":"agent-a@example.test"}');
