begin;
create table if not exists public.rv164_google_states (
 state_hash text primary key, user_id uuid not null references auth.users(id) on delete cascade,
 verifier text not null, expires_at timestamptz not null
);
create table if not exists public.rv164_google_connections (
 user_id uuid primary key references auth.users(id) on delete cascade,
 refresh_envelope text not null, accounts jsonb not null default '[]'::jsonb,
 default_customer_id text, updated_at timestamptz not null default now()
);
alter table public.rv164_google_states enable row level security;
alter table public.rv164_google_connections enable row level security;
revoke all on public.rv164_google_states, public.rv164_google_connections from public, anon, authenticated;
grant select,insert,update,delete on public.rv164_google_states,public.rv164_google_connections to service_role;
commit;
