-- Disposable fixture, never run in production.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END $$;
create schema auth;
create table auth.users(id uuid primary key,email_confirmed_at timestamptz,banned_until timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth to authenticated;
create table public.brokerage_members(user_id uuid primary key references auth.users(id),brokerage_id uuid not null,role text not null);
create table public.office_agents(user_id uuid primary key,brokerage_id uuid not null,reviewer_id uuid not null,status text not null);
create table public.transaction_reviewers(agent_id uuid primary key,admin_id uuid not null,check(agent_id<>admin_id));
create table public.deal_files(id uuid primary key,user_id uuid not null,brokerage_id uuid not null,review_status text not null);
insert into auth.users select ('00000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid,now(),null from generate_series(1,8) n;
insert into public.brokerage_members values
 ('00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000000','agent'),
 ('00000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000000','admin'),
 ('00000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000000','admin'),
 ('00000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000000','agent'),
 ('00000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-000000000000','admin'),
 ('00000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000000','agent'),
 ('00000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000000','admin'),
 ('00000000-0000-0000-0000-000000000008','10000000-0000-0000-0000-000000000000','agent');
insert into public.office_agents values('00000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000005','Active');
insert into public.transaction_reviewers values('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000003');
insert into public.deal_files values
 ('90000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000000','Draft'),
 ('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000000','Draft');
