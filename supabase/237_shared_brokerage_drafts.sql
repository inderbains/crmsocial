-- Additive office-only draft storage. Private user drafts remain untouched.
begin;
create table if not exists public.rv237_brokerage_drafts (
 id uuid primary key default gen_random_uuid(),
 brokerage_id uuid not null references public.brokerages(id) on delete cascade,
 recipient text not null default '' check (char_length(recipient) <= 254),
 subject text not null default '' check (char_length(subject) <= 180),
 body text not null default '' check (char_length(body) <= 10000),
 updated_at timestamptz not null default now()
);
create index if not exists rv237_brokerage_drafts_office_updated_idx
 on public.rv237_brokerage_drafts(brokerage_id,updated_at desc);
alter table public.rv237_brokerage_drafts enable row level security;
revoke all on table public.rv237_brokerage_drafts from public, anon, authenticated;
grant select, insert, update, delete on table public.rv237_brokerage_drafts to service_role;
commit;
