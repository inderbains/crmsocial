begin;
create table if not exists public.rv_document_kit_drafts (
 deal_id uuid primary key references public.deal_files(id) on delete cascade,
 user_id uuid not null references auth.users(id),
 brokerage_id uuid not null references public.brokerages(id),
 documents jsonb not null check(jsonb_typeof(documents)='array' and jsonb_array_length(documents) between 1 and 20 and octet_length(documents::text)<=15000000),
 updated_at timestamptz not null default now()
);
alter table public.rv_document_kit_drafts enable row level security;
revoke all on public.rv_document_kit_drafts from public,anon,authenticated;
grant select,insert,update,delete on public.rv_document_kit_drafts to authenticated;
drop policy if exists rv135_owner on public.rv_document_kit_drafts;
create policy rv135_owner on public.rv_document_kit_drafts for all to authenticated
using(user_id=auth.uid() and brokerage_id=public.current_brokerage() and exists(select 1 from public.deal_files d where d.id=deal_id and d.user_id=auth.uid() and d.brokerage_id=public.current_brokerage()))
with check(user_id=auth.uid() and brokerage_id=public.current_brokerage() and exists(select 1 from public.deal_files d where d.id=deal_id and d.user_id=auth.uid() and d.brokerage_id=public.current_brokerage() and d.review_status in ('Draft','Changes requested')));
commit;
