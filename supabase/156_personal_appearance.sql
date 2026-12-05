begin;
create table if not exists public.rv_personal_appearance (
 user_id uuid primary key references auth.users(id) on delete cascade,
 primary_color text not null check(primary_color ~ '^#[0-9A-Fa-f]{6}$'),
 accent_color text not null check(accent_color ~ '^#[0-9A-Fa-f]{6}$'),
 background_color text not null check(background_color ~ '^#[0-9A-Fa-f]{6}$'),
 panel_color text check(panel_color ~ '^#[0-9A-Fa-f]{6}$')
);
alter table public.rv_personal_appearance enable row level security;
revoke all on public.rv_personal_appearance from public, anon, authenticated;
grant select, insert, update, delete on public.rv_personal_appearance to authenticated;
drop policy if exists personal_appearance_owner on public.rv_personal_appearance;
create policy personal_appearance_owner on public.rv_personal_appearance for all to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
commit;
