begin;
create table if not exists public.rv_mail_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 provider text not null check(provider in ('google','microsoft')),
 email text not null, secret text not null, updated_at timestamptz not null default now()
);
create table if not exists public.rv_mail_oauth_states (
 state text primary key, user_id uuid not null references auth.users(id) on delete cascade,
 provider text not null check(provider in ('google','microsoft')), verifier text not null,
 expires_at timestamptz not null
);
create table if not exists public.rv_mail_outbox (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 recipient text not null, subject text not null, body text not null,
 contact_id uuid, sender text not null, status text not null default 'pending' check(status in ('pending','accepted','failed','unknown')),
 created_at timestamptz not null default now()
);
create index if not exists rv_mail_outbox_owner_time on public.rv_mail_outbox(user_id,created_at desc);
alter table public.rv_mail_connections enable row level security;
alter table public.rv_mail_oauth_states enable row level security;
alter table public.rv_mail_outbox enable row level security;
revoke all on public.rv_mail_connections,public.rv_mail_oauth_states,public.rv_mail_outbox from public,anon,authenticated;
grant all on public.rv_mail_connections,public.rv_mail_oauth_states,public.rv_mail_outbox to service_role;
create or replace function public.rv_mail_reserve(p_user uuid,p_to text,p_subject text,p_body text,p_contact uuid,p_sender text) returns uuid language plpgsql security invoker set search_path=public as $$
declare result uuid;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text,136));
 if (select count(*) from public.rv_mail_outbox where user_id=p_user and created_at>now()-interval '1 hour')>=20 or (select count(*) from public.rv_mail_outbox where user_id=p_user and created_at>now()-interval '1 day')>=100 then raise exception 'Mail pilot sending limit reached'; end if;
 insert into public.rv_mail_outbox(user_id,recipient,subject,body,contact_id,sender) values(p_user,p_to,p_subject,p_body,p_contact,p_sender) returning id into result;
 return result;
end $$;
revoke all on function public.rv_mail_reserve(uuid,text,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.rv_mail_reserve(uuid,text,text,text,uuid,text) to service_role;
commit;
