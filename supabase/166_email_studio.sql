begin;
create table if not exists public.rv166_email_signature (
 user_id uuid primary key references auth.users(id) on delete cascade,
 signature text not null default '' check (char_length(signature)<=1500)
);
alter table public.rv166_email_signature enable row level security;
revoke all on public.rv166_email_signature from anon, authenticated;
grant select,insert,update,delete on public.rv166_email_signature to authenticated;
drop policy if exists rv166_own_signature on public.rv166_email_signature;
create policy rv166_own_signature on public.rv166_email_signature for all to authenticated using (auth.uid()=user_id) with check (auth.uid()=user_id);
commit;
