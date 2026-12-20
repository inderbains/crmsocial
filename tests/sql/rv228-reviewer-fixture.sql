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
create table public.deal_files(id uuid primary key,user_id uuid not null,brokerage_id uuid not null,review_status text not null,kind text not null default 'Sale');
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
insert into public.deal_files(id,user_id,brokerage_id,review_status) values
 ('90000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000000','Draft'),
 ('90000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000000','Draft');

-- Boundary fixture matches the live legacy reviewer predicate verbatim.
create function public.rv_tx_action(p_deal uuid,p_action text,p_date date default null,p_document uuid default null,p_note text default '') returns void language plpgsql security definer set search_path='' as $$
declare d public.deal_files;
begin
 select * into d from public.deal_files where id=p_deal for update;
 if not found or d.user_id<>auth.uid() then raise exception 'File unavailable'; end if;
 if p_action='firm' and d.kind='Sale' and d.review_status='Draft' then
  if not exists(select 1 from public.transaction_reviewers r join public.brokerage_members m on m.user_id=r.admin_id and m.brokerage_id=d.brokerage_id and m.role='admin' where r.agent_id=d.user_id) then raise exception 'No assigned reviewer';end if;
  if p_document is null then raise exception 'Document required'; end if;
  update public.deal_files set review_status='Submitted' where id=d.id;
 else raise exception 'Review not permitted'; end if;
end $$;
revoke all on function public.rv_tx_action(uuid,text,date,uuid,text) from public,anon;
grant execute on function public.rv_tx_action(uuid,text,date,uuid,text) to authenticated;
insert into public.deal_files(id,user_id,brokerage_id,review_status) values
 ('90000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-000000000000','Draft');
