begin;
create table public.rv_brokerage_mailboxes (
 brokerage_id uuid primary key references public.brokerages(id) on delete cascade,
 email text not null, secret text not null, updated_at timestamptz not null default now()
);
create table public.rv_brokerage_mail_log (
 id uuid primary key default gen_random_uuid(), brokerage_id uuid not null references public.brokerages(id) on delete cascade,
 actor_id uuid not null, sender text not null, recipient text not null, subject text not null,
 request_id uuid not null, status text not null default 'pending' check(status in ('pending','accepted','failed','unknown')),
 created_at timestamptz not null default now(), unique(brokerage_id,request_id)
);
create index rv_brokerage_mail_log_time on public.rv_brokerage_mail_log(brokerage_id,created_at desc);
alter table public.rv_brokerage_mailboxes enable row level security;
alter table public.rv_brokerage_mail_log enable row level security;
revoke all on public.rv_brokerage_mailboxes,public.rv_brokerage_mail_log from public,anon,authenticated;
grant all on public.rv_brokerage_mailboxes,public.rv_brokerage_mail_log to service_role;
create function public.rv147_admin(p_user uuid,p_brokerage uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from public.brokerage_members m join auth.users u on u.id=m.user_id where m.user_id=p_user and m.brokerage_id=p_brokerage and m.role='admin' and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()) and not exists(select 1 from public.office_agents a where a.user_id=m.user_id and a.status='Inactive'))
$$;
create function public.rv147_reserve(p_user uuid,p_brokerage uuid,p_sender text,p_recipient text,p_subject text,p_request uuid,p_secret text) returns uuid language plpgsql security invoker set search_path='' as $$
declare result uuid;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_brokerage::text,147));
 if not public.rv147_admin(p_user,p_brokerage) or not exists(select 1 from public.rv_brokerage_mailboxes where brokerage_id=p_brokerage and email=p_sender and secret=p_secret) then raise exception 'Mailbox authorization changed'; end if;
 if (select count(*) from public.rv_brokerage_mail_log where brokerage_id=p_brokerage and created_at>now()-interval '1 hour')>=20 or (select count(*) from public.rv_brokerage_mail_log where brokerage_id=p_brokerage and created_at>now()-interval '1 day')>=100 then raise exception 'Shared mailbox limit reached'; end if;
 insert into public.rv_brokerage_mail_log(brokerage_id,actor_id,sender,recipient,subject,request_id) values(p_brokerage,p_user,p_sender,p_recipient,p_subject,p_request) returning id into result;
 return result;
end $$;
revoke all on function public.rv147_admin(uuid,uuid),public.rv147_reserve(uuid,uuid,text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.rv147_admin(uuid,uuid),public.rv147_reserve(uuid,uuid,text,text,text,uuid,text) to service_role;
commit;
