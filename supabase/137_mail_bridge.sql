begin;
create table if not exists public.rv_mail_bridge_attempts (
 request_key text primary key, user_id uuid not null references auth.users(id) on delete cascade,
 payload_hash text not null, status text not null default 'pending' check(status in ('pending','accepted','failed','unknown')),
 outbox_id uuid, created_at timestamptz not null default now()
);
alter table public.rv_mail_bridge_attempts enable row level security;
revoke all on public.rv_mail_bridge_attempts from public,anon,authenticated;
grant all on public.rv_mail_bridge_attempts to service_role;
commit;
