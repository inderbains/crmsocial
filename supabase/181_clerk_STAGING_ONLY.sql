-- ONLY on a separate staging Supabase project with no real client data.
-- No security definer, no data access, no account creation, no UUID cast.
begin;
create or replace function public.rv_clerk_pilot_181_subject()
returns text language sql stable security invoker set search_path = ''
as $$
  select case when auth.jwt()->>'role' = 'authenticated'
    and (auth.jwt()->>'sub') ~ '^user_[A-Za-z0-9]+$'
    then auth.jwt()->>'sub' else null end;
$$;
revoke all on function public.rv_clerk_pilot_181_subject() from public, anon, authenticated;
grant execute on function public.rv_clerk_pilot_181_subject() to authenticated;
commit;
