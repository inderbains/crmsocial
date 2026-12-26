-- Restore missing/stale reviewer links without weakening firm-sale approval.
-- Requires 004, 005, 009, 052. Keeps every valid existing reviewer assignment.
-- A sole brokerage administrator can SUBMIT an own sale for later review, never approve it.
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

-- Administrative ownership is not reviewer authority. Only a verified, active
-- sole brokerage administrator may queue their own sale without a reviewer.
create or replace function public.rv228_can_queue_own_sale(p_owner uuid,p_brokerage uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_owner=auth.uid() and exists (
  select 1 from public.brokerage_members m join auth.users u on u.id=m.user_id
  where m.user_id=p_owner and m.brokerage_id=p_brokerage and m.role='admin'
   and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
   and not exists(select 1 from public.office_agents a where a.user_id=p_owner and a.status='Inactive')
 ) and not exists (
  select 1 from public.brokerage_members m where m.brokerage_id=p_brokerage
   and m.role='admin' and m.user_id<>p_owner
 )
$$;
revoke all on function public.rv228_can_queue_own_sale(uuid,uuid) from public,anon,authenticated,service_role;

create or replace function public.rv228_ensure_file_reviewer(p_deal uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare owner_id uuid; brokerage_id uuid; file_kind text;
begin
 select d.user_id,d.brokerage_id,d.kind into owner_id,brokerage_id,file_kind from public.deal_files d
 join public.brokerage_members m on m.user_id=d.user_id and m.brokerage_id=d.brokerage_id
 where d.id=p_deal and d.user_id=auth.uid() and d.review_status in ('Draft','Changes requested','Submitted','Approved');
 if owner_id is null then raise exception 'Transaction unavailable'; end if;
 if public.rv228_repair_reviewer(owner_id) then return true; end if;
 return file_kind='Sale' and public.rv228_can_queue_own_sale(owner_id,brokerage_id);
end $$;
revoke all on function public.rv228_ensure_file_reviewer(uuid) from public,anon,service_role;
grant execute on function public.rv228_ensure_file_reviewer(uuid) to authenticated;
-- Modify just the old firm-submission reviewer precondition. Preserve all other
-- original validation, lifecycle, legal document, approval and trust safeguards.
-- The original function is already deployed; fail closed if its body is unknown.
do $rv228_patch$
declare
 definition text;
 old_guard constant text := 'if not exists(select 1 from public.transaction_reviewers r join public.brokerage_members m on m.user_id=r.admin_id and m.brokerage_id=d.brokerage_id and m.role=''admin'' where r.agent_id=d.user_id) then raise exception ''No assigned reviewer'';end if;';
 new_guard constant text := 'if not exists(select 1 from public.transaction_reviewers r join public.brokerage_members m on m.user_id=r.admin_id and m.brokerage_id=d.brokerage_id and m.role=''admin'' where r.agent_id=d.user_id) and not public.rv228_can_queue_own_sale(d.user_id,d.brokerage_id) then raise exception ''No assigned reviewer'';end if;';
begin
 select pg_get_functiondef('public.rv_tx_action(uuid,text,date,uuid,text)'::regprocedure) into definition;
 if strpos(definition,new_guard)>0 then return; end if;
 if strpos(definition,old_guard)=0 or length(definition)-length(replace(definition,old_guard,''))<>length(old_guard) then
  raise exception 'Unexpected firm-sale submission function; no changes applied';
 end if;
 execute replace(definition,old_guard,new_guard);
end $rv228_patch$;
commit;
notify pgrst,'reload schema';
