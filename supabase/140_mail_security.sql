begin;
create table if not exists public.rv_mail_connection_attempts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 window_start timestamptz not null default now(), attempts integer not null default 0
);
alter table public.rv_mail_connection_attempts enable row level security;
revoke all on public.rv_mail_connection_attempts from public,anon,authenticated;
grant all on public.rv_mail_connection_attempts to service_role;
create or replace function public.rv_mail_connection_attempt(p_user uuid) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare n integer;
begin
 insert into public.rv_mail_connection_attempts(user_id,attempts) values(p_user,1)
 on conflict(user_id) do update set attempts=case when rv_mail_connection_attempts.window_start<=now()-interval '10 minutes' then 1 else rv_mail_connection_attempts.attempts+1 end,
 window_start=case when rv_mail_connection_attempts.window_start<=now()-interval '10 minutes' then now() else rv_mail_connection_attempts.window_start end returning attempts into n;
 if n>10 then raise exception 'Connection attempt limit reached'; end if;
end $$;
revoke all on function public.rv_mail_connection_attempt(uuid) from public,anon,authenticated;
grant execute on function public.rv_mail_connection_attempt(uuid) to service_role;
alter table public.rv_mail_schedule add column if not exists claimed_at timestamptz;
-- Never automatically retry an ambiguous prior send.
update public.rv_mail_schedule set status='unknown',finished_at=now() where status='processing' and claimed_at is null;
commit;
