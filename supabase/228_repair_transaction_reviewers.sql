-- Restore missing/stale reviewer links without weakening firm-sale approval.
-- Requires 004, 005, 009. Keeps every valid existing reviewer assignment.
begin;
create or replace function public.rv228_repair_reviewer(p_owner uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare b uuid; chosen uuid; candidates uuid[];
begin
 select m.brokerage_id into b from public.brokerage_members m
 join auth.users u on u.id=m.user_id
 where m.user_id=p_owner and u.email_confirmed_at is not null
  and (u.banned_until is null or u.banned_until<=now())
  and not exists(select 1 from public.office_agents a where a.user_id=m.user_id and a.status='Inactive');
 if b is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,228));
 -- Preserve a current, active same-brokerage reviewer. Never self-assign.
 if exists(select 1 from public.transaction_reviewers r
   join public.brokerage_members m on m.user_id=r.admin_id and m.brokerage_id=b and m.role='admin'
   join auth.users u on u.id=m.user_id
   where r.agent_id=p_owner and r.admin_id<>p_owner and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<=now())
    and not exists(select 1 from public.office_agents a where a.user_id=m.user_id and a.status='Inactive')) then return true; end if;
 -- Recover the reviewer explicitly selected on the agent's active office profile.
 select a.reviewer_id into chosen from public.office_agents a
 join public.brokerage_members m on m.user_id=a.reviewer_id and m.brokerage_id=b and m.role='admin'
 join auth.users u on u.id=m.user_id
 where a.user_id=p_owner and a.brokerage_id=b and a.status='Active' and a.reviewer_id<>p_owner
 and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and not exists(select 1 from public.office_agents x where x.user_id=m.user_id and x.status='Inactive');
 if chosen is null then
  -- If there is exactly one eligible non-self administrator, route the submission
  -- there. With several candidates, the brokerage must select a reviewer.
  select array_agg(m.user_id order by m.user_id) into candidates from public.brokerage_members m
  join auth.users u on u.id=m.user_id
  where m.brokerage_id=b and m.role='admin' and m.user_id<>p_owner
   and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
   and not exists(select 1 from public.office_agents a where a.user_id=m.user_id and a.status='Inactive');
  if coalesce(cardinality(candidates),0)<>1 then return false; end if;
  chosen:=candidates[1];
 end if;
 insert into public.transaction_reviewers(agent_id,admin_id) values(p_owner,chosen)
 on conflict(agent_id) do update set admin_id=excluded.admin_id;
 return true;
end $$;
revoke all on function public.rv228_repair_reviewer(uuid) from public,anon,authenticated,service_role;

-- Repair current agents and transaction-owning brokerage administrators.
-- No submission, approval or finance state is changed.
select public.rv228_repair_reviewer(m.user_id)
from public.brokerage_members m
where m.role='agent' or exists(select 1 from public.deal_files d where d.user_id=m.user_id and d.brokerage_id=m.brokerage_id);

create or replace function public.rv228_ensure_file_reviewer(p_deal uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare owner_id uuid;
begin
 select d.user_id into owner_id from public.deal_files d
 join public.brokerage_members m on m.user_id=d.user_id and m.brokerage_id=d.brokerage_id
 where d.id=p_deal and d.user_id=auth.uid() and d.review_status in ('Draft','Changes requested','Submitted','Approved');
 if owner_id is null then raise exception 'Transaction unavailable'; end if;
 return public.rv228_repair_reviewer(owner_id);
end $$;
revoke all on function public.rv228_ensure_file_reviewer(uuid) from public,anon,service_role;
grant execute on function public.rv228_ensure_file_reviewer(uuid) to authenticated;
commit;
