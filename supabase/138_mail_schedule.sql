begin;
create table if not exists public.rv_mail_schedule (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 sender text not null, recipient text not null, subject text not null, body text not null,
 contact_id uuid, due_at timestamptz not null, status text not null default 'queued' check(status in ('queued','processing','accepted','failed','unknown','cancelled')),
 created_at timestamptz not null default now(), finished_at timestamptz
);
create index if not exists rv_mail_schedule_due on public.rv_mail_schedule(status,due_at);
alter table public.rv_mail_schedule enable row level security;
revoke all on public.rv_mail_schedule from public,anon,authenticated;
grant all on public.rv_mail_schedule to service_role;
commit;
