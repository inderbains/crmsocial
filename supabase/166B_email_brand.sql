begin;
alter table public.rv166_email_signature add column if not exists brand jsonb not null default '{}'::jsonb;
commit;
