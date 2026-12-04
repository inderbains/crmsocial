begin;
alter table public.rv_brokerage_mailboxes add column if not exists provider text not null default 'smtp' check(provider in ('smtp','google','microsoft'));
create table if not exists public.rv_brokerage_oauth_states (
 state text primary key, user_id uuid not null references auth.users(id) on delete cascade,
 brokerage_id uuid not null references public.brokerages(id) on delete cascade,
 provider text not null check(provider in ('google','microsoft')), verifier text not null,
 expected_email text not null, expires_at timestamptz not null
);
alter table public.rv_brokerage_oauth_states enable row level security;
revoke all on public.rv_brokerage_oauth_states from public,anon,authenticated;
grant all on public.rv_brokerage_oauth_states to service_role;
commit;
