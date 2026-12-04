begin;
create table if not exists public.rv_mail_marketing_preferences (
 user_id uuid not null references auth.users(id) on delete cascade,
 recipient text not null check(recipient=lower(trim(recipient)) and length(recipient)<=254),
 unsubscribed_at timestamptz,
 created_at timestamptz not null default now(),
 primary key(user_id,recipient)
);
alter table public.rv_mail_marketing_preferences enable row level security;
revoke all on public.rv_mail_marketing_preferences from public,anon,authenticated;
grant select,insert,update on public.rv_mail_marketing_preferences to service_role;
commit;
