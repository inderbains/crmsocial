-- Disposable CI only: augment the existing fixture for real 091/093 and 189.
ALTER TABLE public.brokerages ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE public.brokerages ADD COLUMN email text;
CREATE TABLE public.workspace_settings(user_id uuid PRIMARY KEY,name text,kind text,updated_at timestamptz DEFAULT now());
CREATE TABLE rv_platform_private.plans(code text PRIMARY KEY,name text,kind text,enabled boolean);
INSERT INTO rv_platform_private.plans VALUES('agent','Independent agent','independent',true),('brokerage','Brokerage','brokerage',true);
CREATE TABLE rv_platform_private.plan_assignments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid UNIQUE,brokerage_id uuid UNIQUE,plan_code text NOT NULL REFERENCES rv_platform_private.plans(code));
CREATE TABLE rv_platform_private.audit(id bigint GENERATED ALWAYS AS IDENTITY,actor_id uuid,action text);
CREATE FUNCTION public.create_own_brokerage(text,text) RETURNS uuid LANGUAGE sql AS $$ SELECT NULL::uuid $$;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES('20000000-0000-4000-8000-000000000009','owner@example.test',now());
INSERT INTO rv_platform_private.admins VALUES('20000000-0000-4000-8000-000000000009');
-- Stub the existing OTP verification only; production uses 085's session-bound guard.
CREATE FUNCTION public.rv_platform_email_verified() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid()='20000000-0000-4000-8000-000000000009'::uuid AND current_setting('rv189.otp',true)='verified'
$$;
