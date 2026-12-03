begin;
create table if not exists public.rv_smart_forms (
 id uuid primary key default gen_random_uuid(), brokerage_id uuid not null references public.brokerages(id),
 title text not null check(length(trim(title)) between 1 and 200),
 category text not null check(category in ('Listing','Sale','General')),
 pdf_base64 text not null check(length(pdf_base64) between 1 and 7000000),
 field_map jsonb not null default '{}' check(jsonb_typeof(field_map)='object'),
 published boolean not null default true, created_at timestamptz not null default now()
);
alter table public.rv_smart_forms enable row level security;
revoke all on public.rv_smart_forms from anon,authenticated;
grant select,insert on public.rv_smart_forms to authenticated;
grant update(published) on public.rv_smart_forms to authenticated;
create policy rv116_read on public.rv_smart_forms for select to authenticated using (brokerage_id=public.current_brokerage() and (published or public.is_brokerage_admin(brokerage_id)));
create policy rv116_insert on public.rv_smart_forms for insert to authenticated with check(brokerage_id=public.current_brokerage() and public.is_brokerage_admin(brokerage_id));
create policy rv116_retire on public.rv_smart_forms for update to authenticated using(brokerage_id=public.current_brokerage() and public.is_brokerage_admin(brokerage_id)) with check(brokerage_id=public.current_brokerage() and public.is_brokerage_admin(brokerage_id));
commit;
