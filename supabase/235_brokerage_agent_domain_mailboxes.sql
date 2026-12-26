begin;
-- Separate address assignments; the domain-scoped credential remains in the existing
-- service-only brokerage sender registry. No private message is exposed to admins.
create table if not exists public.rv235_agent_mailboxes(
 id uuid primary key default gen_random_uuid(),
 brokerage_id uuid not null references public.rv182f_domains(brokerage_id) on delete restrict,
 user_id uuid references auth.users(id) on delete set null,
 provider_id uuid not null,
 email text not null unique check(email=lower(email) and length(email)<=254 and length(split_part(email,'@',1))<=64 and email ~ '^[a-z0-9]+([._-][a-z0-9]+)*@[a-z0-9.-]+[.][a-z]{2,63}$' and split_part(email,'@',2)<>'realvolt.ca' and split_part(email,'@',2) not like '%.realvolt.ca'),
 enabled boolean not null default false,
 revoked_at timestamptz,
 assigned_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 check(revoked_at is null or not enabled)
);
create unique index if not exists rv235_one_current_assignment on public.rv235_agent_mailboxes(brokerage_id,user_id) where revoked_at is null and user_id is not null;
create index if not exists rv235_agent_mailboxes_brokerage on public.rv235_agent_mailboxes(brokerage_id);
create index if not exists rv235_agent_mailboxes_user on public.rv235_agent_mailboxes(user_id);
create index if not exists rv235_agent_mailboxes_assigned_by on public.rv235_agent_mailboxes(assigned_by);
alter table public.rv235_agent_mailboxes enable row level security;
revoke all on public.rv235_agent_mailboxes from public,anon,authenticated;
grant select,insert,update,delete on public.rv235_agent_mailboxes to service_role;

-- Membership departure retires the former mailbox. The address remains reserved
-- and can only be restored to the original user by a current brokerage admin.
create or replace function public.rv235_retire_departing_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' then
  if new.brokerage_id=old.brokerage_id then return new; end if;
 end if;
 update public.rv235_agent_mailboxes set enabled=false,revoked_at=now()
 where user_id=old.user_id and brokerage_id=old.brokerage_id and revoked_at is null;
 if TG_OP='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.rv235_retire_departing_member() from public,anon,authenticated;
drop trigger if exists rv235_retire_departing_member on public.brokerage_members;
create trigger rv235_retire_departing_member after update of brokerage_id or delete on public.brokerage_members for each row execute function public.rv235_retire_departing_member();

-- Centralized, fail-closed membership check; an active personal identity must exist.
create or replace function public.rv235_active_agent(p_user uuid,p_brokerage uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.brokerage_members m join auth.users u on u.id=m.user_id
 where m.user_id=p_user and m.brokerage_id=p_brokerage and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now())
 and not exists(select 1 from public.office_agents o where o.user_id=p_user and o.status='Inactive')
 and (select count(*) from public.rv_managed_sender_identities i where i.user_id=p_user and i.active)=1)
$$;

create or replace function public.rv235_admin_agent_mailboxes(p_admin uuid,p_brokerage uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare d record; members jsonb;
begin
 if not public.rv147_admin(p_admin,p_brokerage) then raise exception 'Brokerage access denied'; end if;
 select x.domain,x.state,x.provider_id,c.status as sender_status,c.email as office_email
 into d from public.rv182f_domains x left join public.rv182k_custom_senders c on c.brokerage_id=x.brokerage_id and c.provider_id=x.provider_id
 where x.brokerage_id=p_brokerage;
 select coalesce(jsonb_agg(jsonb_build_object('userId',m.user_id,'name',coalesce(nullif(p.full_name,''),i.display_name,'Agent'),'role',m.role,
 'baseEmail',i.email,'eligible',public.rv235_active_agent(m.user_id,p_brokerage),'address',a.email,'enabled',coalesce(a.enabled,false)) order by coalesce(nullif(p.full_name,''),i.display_name,'Agent')), '[]'::jsonb)
 into members
 from public.brokerage_members m left join public.agent_workspace_profiles p on p.user_id=m.user_id
 left join lateral(select display_name,email from public.rv_managed_sender_identities where user_id=m.user_id and active limit 1) i on true
 left join public.rv235_agent_mailboxes a on a.brokerage_id=m.brokerage_id and a.user_id=m.user_id and a.revoked_at is null
 where m.brokerage_id=p_brokerage;
 return jsonb_build_object('domain',d.domain,'ready',coalesce(d.state='verified' and d.sender_status='ready',false),'sharedAddress',d.office_email,'members',members);
end $$;

create or replace function public.rv235_assign_agent_mailbox(p_admin uuid,p_brokerage uuid,p_user uuid,p_local text) returns boolean
language plpgsql security definer set search_path='' as $$
declare d record; addr text; old public.rv235_agent_mailboxes%rowtype;
begin
 if not public.rv147_admin(p_admin,p_brokerage) or not public.rv235_active_agent(p_user,p_brokerage) then raise exception 'Active brokerage member required'; end if;
 if p_local is null or p_local !~ '^[a-z0-9]+([._-][a-z0-9]+)*$' or length(p_local)>64
 or p_local in ('info','office','admin','support','security','postmaster','abuse','billing','notifications','noreply','no-reply','accounting','trust','compliance','legal','hr') then raise exception 'Choose an individual address, not a reserved office name'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_brokerage::text,235));
 select x.domain,x.provider_id,c.email as office_email into d
 from public.rv182f_domains x join public.rv182k_custom_senders c on c.brokerage_id=x.brokerage_id and c.provider_id=x.provider_id and c.status='ready' and c.key_ciphertext is not null
 where x.brokerage_id=p_brokerage and x.state='verified';
 if not found then raise exception 'Verify the brokerage domain and activate its sending mailbox first'; end if;
 addr:=p_local||'@'||d.domain;
 if addr=d.office_email or length(addr)>254 or exists(select 1 from public.rv182k2_personal_domains p where p.email=addr) then raise exception 'Address unavailable'; end if;
 -- Require authorization again after the advisory lock.
 if not public.rv147_admin(p_admin,p_brokerage) or not public.rv235_active_agent(p_user,p_brokerage) then raise exception 'Access changed'; end if;
 select * into old from public.rv235_agent_mailboxes where email=addr for update;
 if found then
  if old.user_id is distinct from p_user or old.brokerage_id<>p_brokerage or old.provider_id<>d.provider_id then raise exception 'Address already reserved'; end if;
  if old.revoked_at is null then return true; end if;
  if exists(select 1 from public.rv235_agent_mailboxes a where a.user_id=p_user and a.brokerage_id=p_brokerage and a.revoked_at is null) then raise exception 'Retire the existing agent address first'; end if;
  update public.rv235_agent_mailboxes set revoked_at=null,enabled=false,assigned_by=p_admin where id=old.id;
  return true;
 end if;
 if exists(select 1 from public.rv235_agent_mailboxes a where a.user_id=p_user and a.brokerage_id=p_brokerage and a.revoked_at is null) then raise exception 'Retire the existing agent address first'; end if;
 insert into public.rv235_agent_mailboxes(brokerage_id,user_id,provider_id,email,assigned_by) values(p_brokerage,p_user,d.provider_id,addr,p_admin);
 return true;
end $$;

create or replace function public.rv235_revoke_agent_mailbox(p_admin uuid,p_brokerage uuid,p_user uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if not public.rv147_admin(p_admin,p_brokerage) then raise exception 'Brokerage access denied'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_brokerage::text,235));
 if not public.rv147_admin(p_admin,p_brokerage) then raise exception 'Access changed'; end if;
 update public.rv235_agent_mailboxes set revoked_at=now(),enabled=false where brokerage_id=p_brokerage and user_id=p_user and revoked_at is null;
 return found;
end $$;

-- Public-to-the-owner settings contain no provider tokens or encrypted credentials.
create or replace function public.rv235_agent_domain_settings(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('brokerage',b.name,'domain',d.domain,'email',a.email,'enabled',coalesce(a.enabled,false),
 'ready',coalesce(a.id is not null and d.state='verified' and c.status='ready' and c.key_ciphertext is not null and a.provider_id=d.provider_id and split_part(a.email,'@',2)=d.domain and a.email<>c.email and public.rv235_active_agent(p_user,m.brokerage_id),false),
 'receivingApproved',exists(select 1 from public.rv182n_receiving_approval r where r.domain=d.domain and r.provider_id=d.provider_id))
 from public.brokerage_members m join public.brokerages b on b.id=m.brokerage_id
 left join public.rv182f_domains d on d.brokerage_id=m.brokerage_id
 left join public.rv182k_custom_senders c on c.brokerage_id=d.brokerage_id and c.provider_id=d.provider_id
 left join public.rv235_agent_mailboxes a on a.user_id=m.user_id and a.brokerage_id=m.brokerage_id and a.revoked_at is null
 where m.user_id=p_user
$$;

-- This service-only function carries encrypted credential material for server delivery.
-- It returns no active route if a member left the brokerage or selected RealVolt.
create or replace function public.rv235_agent_domain_route(p_user uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',a.id,'brokerage_id',a.brokerage_id,'email',a.email,'domain',d.domain,'provider_id',d.provider_id,
 'ownership_token',d.ownership_token,'state',d.state,'office_email',c.email,'key_ciphertext',c.key_ciphertext,
 'ready',coalesce(d.state='verified' and c.status='ready' and c.key_ciphertext is not null and a.provider_id=d.provider_id and split_part(a.email,'@',2)=d.domain and a.email<>c.email,false))
 from public.rv235_agent_mailboxes a
 join public.brokerage_members m on m.user_id=a.user_id and m.brokerage_id=a.brokerage_id
 left join public.rv182f_domains d on d.brokerage_id=a.brokerage_id
 left join public.rv182k_custom_senders c on c.brokerage_id=a.brokerage_id and c.provider_id=d.provider_id
 where a.user_id=p_user and a.revoked_at is null and a.enabled and public.rv235_active_agent(p_user,a.brokerage_id)
$$;

create or replace function public.rv235_toggle_agent_mailbox(p_user uuid,p_enabled boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare b uuid; cfg jsonb;
begin
 select brokerage_id into b from public.brokerage_members where user_id=p_user;
 if b is null or not public.rv235_active_agent(p_user,b) then raise exception 'Active brokerage membership required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(b::text,235));
 cfg:=public.rv235_agent_domain_settings(p_user);
 if p_enabled and not coalesce((cfg->>'ready')::boolean,false) then raise exception 'Brokerage address unavailable'; end if;
 update public.rv235_agent_mailboxes set enabled=p_enabled where user_id=p_user and brokerage_id=b and revoked_at is null;
 return found;
end $$;

-- SQL enrollment and server send use the same sender selection.
create or replace function public.rv235_personal_sender(p_user uuid) returns text
language plpgsql stable security definer set search_path='' as $$
declare base text; route jsonb; d public.rv182k2_personal_domains%rowtype;
begin
 select case when count(*)=1 then min(s.email) end into base
 from public.rv_managed_sender_identities s join auth.users u on u.id=s.user_id
 where s.user_id=p_user and s.active and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and not exists(select 1 from public.office_agents a where a.user_id=s.user_id and a.status='Inactive');
 if base is null then return null; end if;
 route:=public.rv235_agent_domain_route(p_user);
 if route is not null then if coalesce((route->>'ready')::boolean,false) then return route->>'email'; else return null; end if; end if;
 select * into d from public.rv182k2_personal_domains where user_id=p_user and enabled;
 if found then
  if d.state='verified' and d.sender_state='ready' and not exists(select 1 from public.brokerage_members where user_id=p_user) then return d.email; else return null; end if;
 end if;
 return base;
end $$;

revoke all on function public.rv235_active_agent(uuid,uuid),public.rv235_admin_agent_mailboxes(uuid,uuid),public.rv235_assign_agent_mailbox(uuid,uuid,uuid,text),public.rv235_revoke_agent_mailbox(uuid,uuid,uuid),public.rv235_agent_domain_settings(uuid),public.rv235_agent_domain_route(uuid),public.rv235_toggle_agent_mailbox(uuid,boolean),public.rv235_personal_sender(uuid) from public,anon,authenticated;
grant execute on function public.rv235_active_agent(uuid,uuid),public.rv235_admin_agent_mailboxes(uuid,uuid),public.rv235_assign_agent_mailbox(uuid,uuid,uuid,text),public.rv235_revoke_agent_mailbox(uuid,uuid,uuid),public.rv235_agent_domain_settings(uuid),public.rv235_agent_domain_route(uuid),public.rv235_toggle_agent_mailbox(uuid,boolean),public.rv235_personal_sender(uuid) to service_role;

-- Preserve the office mailbox as a distinct address; prevent a future office
-- sender update from claiming a retired or active private agent address.
create or replace function public.rv235_guard_office_address() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.brokerage_id::text,235));
 if exists(select 1 from public.rv235_agent_mailboxes where email=new.email) then raise exception 'Address reserved for an agent mailbox'; end if;
 return new;
end $$;
revoke all on function public.rv235_guard_office_address() from public,anon,authenticated;
drop trigger if exists rv235_guard_office_address on public.rv182k_custom_senders;
create trigger rv235_guard_office_address before insert or update of email on public.rv182k_custom_senders for each row execute function public.rv235_guard_office_address();

-- Existing signed inbound webhook continues validating provider ownership and MX;
-- these exact matches deliver agent messages to the existing private inbox.
CREATE OR REPLACE FUNCTION public.rv182n_custom_receive_candidates(p_addresses text[])
 RETURNS TABLE(identity_id uuid, owner_id uuid, brokerage_id uuid, email text, domain text, ownership_token text, provider_id uuid)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT i.id,i.user_id,NULL::uuid,d.email,d.domain,d.ownership_token,d.provider_id
 FROM public.rv182k2_personal_domains d JOIN public.rv182n_receiving_approval a ON a.domain=d.domain AND a.provider_id=d.provider_id
 JOIN public.rv_managed_sender_identities i ON i.user_id=d.user_id AND i.active
 JOIN auth.users u ON u.id=d.user_id
 WHERE d.email=ANY(p_addresses) AND d.state='verified' AND d.sender_state='ready' AND split_part(d.email,'@',2)=d.domain
 AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND NOT EXISTS(SELECT 1 FROM public.office_agents o WHERE o.user_id=u.id AND o.status='Inactive')
 AND NOT EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.user_id=u.id)
 UNION ALL
 SELECT i.id,d.brokerage_id,d.brokerage_id,c.email,d.domain,d.ownership_token,d.provider_id
 FROM public.rv182f_domains d JOIN public.rv182n_receiving_approval a ON a.domain=d.domain AND a.provider_id=d.provider_id
 JOIN public.rv182k_custom_senders c ON c.brokerage_id=d.brokerage_id AND c.provider_id=d.provider_id AND c.status='ready'
 JOIN public.rv_managed_sender_identities i ON i.brokerage_id=d.brokerage_id AND i.active
 WHERE c.email=ANY(p_addresses) AND d.state='verified' AND split_part(c.email,'@',2)=d.domain
 AND EXISTS(SELECT 1 FROM public.brokerage_members m WHERE m.brokerage_id=d.brokerage_id AND m.role='admin' AND public.rv147_admin(m.user_id,d.brokerage_id))
 UNION ALL
 SELECT i.id,a.user_id,NULL::uuid,a.email,d.domain,d.ownership_token,d.provider_id
 FROM public.rv235_agent_mailboxes a
 JOIN public.rv182f_domains d ON d.brokerage_id=a.brokerage_id AND d.provider_id=a.provider_id
 JOIN public.rv182n_receiving_approval r ON r.domain=d.domain AND r.provider_id=d.provider_id
 JOIN public.rv182k_custom_senders c ON c.brokerage_id=d.brokerage_id AND c.provider_id=d.provider_id AND c.status='ready'
 JOIN public.rv_managed_sender_identities i ON i.user_id=a.user_id AND i.active
 WHERE a.email=ANY(p_addresses) AND a.revoked_at IS NULL AND d.state='verified'
 AND split_part(a.email,'@',2)=d.domain AND a.email<>c.email AND public.rv235_active_agent(a.user_id,a.brokerage_id);
$function$;

CREATE OR REPLACE FUNCTION public.rv182n_pending_receive(p_addresses text[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.rv182k2_personal_domains d WHERE d.email=ANY(p_addresses) AND d.sender_state='ready' AND NOT EXISTS(SELECT 1 FROM public.rv182n_receiving_approval a WHERE a.domain=d.domain AND a.provider_id=d.provider_id))
 OR EXISTS(SELECT 1 FROM public.rv182k_custom_senders c JOIN public.rv182f_domains d ON d.brokerage_id=c.brokerage_id AND d.provider_id=c.provider_id WHERE c.email=ANY(p_addresses) AND c.status='ready' AND NOT EXISTS(SELECT 1 FROM public.rv182n_receiving_approval a WHERE a.domain=d.domain AND a.provider_id=d.provider_id))
 OR EXISTS(SELECT 1 FROM public.rv235_agent_mailboxes a JOIN public.rv182f_domains d ON d.brokerage_id=a.brokerage_id AND d.provider_id=a.provider_id
 WHERE a.email=ANY(p_addresses) AND a.revoked_at IS NULL AND public.rv235_active_agent(a.user_id,a.brokerage_id)
 AND NOT EXISTS(SELECT 1 FROM public.rv182n_receiving_approval r WHERE r.domain=d.domain AND r.provider_id=d.provider_id));
$function$;

revoke all on function public.rv182n_custom_receive_candidates(text[]),public.rv182n_pending_receive(text[]) from public,anon,authenticated;
grant execute on function public.rv182n_custom_receive_candidates(text[]),public.rv182n_pending_receive(text[]) to service_role;

-- New and legacy open-house enrollment snapshot the selected personal sender.
CREATE OR REPLACE FUNCTION public.rv_oh_auto_followup_v234()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare ev public.open_house_events%rowtype; cfg public.rv_oh_campaign_settings%rowtype;
 sender_email text; addr text;
 standard_steps jsonb:=$steps$[{"enabled":true,"day":0,"subject":"Thank you for visiting {{property}}","body":"It was a pleasure welcoming you to the open house. Thank you for taking the time to explore the home. Please feel free to ask me any questions about the property."},{"enabled":true,"day":1,"subject":"What did you think of {{property}}?","body":"I wanted to follow up on your visit to {{property}}. Are you interested in this home? If you have questions, would like more information or would like to arrange a private showing, I would be happy to help."},{"enabled":true,"day":3,"subject":"A helpful guide for your home search","body":"Whether you are buying your first home or planning your next move, I hope this guide makes the process easier. It covers preparing your finances, property searches, offers and completion. Please reach out if you would like to discuss your next steps."},{"enabled":true,"day":7,"subject":"Can I help you find the right home?","body":"If {{property}} wasn't quite the right fit, I would be happy to help you find similar homes. Let me know your preferred neighbourhoods, budget and must-haves, and I can tailor a search to your needs."},{"enabled":true,"day":14,"subject":"Here whenever you are ready","body":"I wanted to check in one last time after your visit to {{property}}. If now is not the right time, no problem at all. If you have questions or would like to discuss your home-buying plans, I would be happy to arrange a no-pressure conversation."}]$steps$::jsonb;
 standard_guide jsonb:=$guide$[{"title":"Choose your REALTOR®","intro":"A trusted professional can help you understand the market, evaluate properties and make informed decisions.","items":[["Local knowledge and experience","Ask about neighbourhoods, recent comparable sales, experience with your property type and familiarity with local market conditions."],["Interview potential agents","Discuss availability, communication style, experience negotiating and how the agent will guide you through the process."],["Understand representation","At an open house, the host may represent the seller rather than you. Ask about representation, disclosure and your options before sharing confidential information."],["Discuss services and fees","Review the scope of services, any buyer representation agreement, compensation and how payments would work before committing. Ask questions about any conflicts."],["Respect existing relationships","If you already have an agent, let the open-house host know. Your agent can arrange showings and help you assess the property."],["Build your professional team","Choose a mortgage professional and a lawyer or notary early. Ask for referrals, compare services and confirm each professional's role."]]},{"title":"Prepare your financing","intro":"Set a budget. Preapproval helps, but is not a final mortgage commitment.","items":[["Get mortgage preapproval","Ask about your borrowing limit, monthly payment, interest rate and conditions. Compare lenders and include ongoing ownership costs."],["Know your down payment","Under 20% generally requires default insurance for eligible insured mortgages; lenders may require more."],["Separate deposit and down payment","The negotiated offer deposit is normally credited toward the purchase price at completion, not an extra down payment."],["Explore savings programs","Ask about the FHSA, Home Buyers' Plan and applicable programs; confirm eligibility and deadlines."]]},{"title":"Find the right property","intro":"Look beyond listing photos. Think about how the home will work for your life, now and in the future.","items":[["Define your must-haves","Set a price range and priorities: bedrooms, bathrooms, layout, outdoor space, parking, storage and accessibility. Distinguish essentials from preferences."],["Walk through with purpose","Check natural light, layout, condition, ventilation, noise, storage and maintenance. Ask about renovations, permits and known issues."],["Understand the neighbourhood","Visit at different times, test your commute and consider schools, transit, amenities, accessibility and future development."],["Compare the value","Review comparable properties, recent sales and condition with your agent. Consider repairs, age, future upkeep and resale factors."],["Review strata and property documents","Ask for property disclosures, title and relevant records. For strata, review bylaws, minutes, finances, depreciation reports, insurance and special levies."],["Verify important details","Confirm parking and storage rights, measurements, zoning or permitted uses, included fixtures and any restrictions important to you."]]},{"title":"Make an informed offer","intro":"Compare properties and prepare an offer that reflects your budget, priorities and the information available.","items":[["Determine your offer strategy","Review comparable sales, days on market, condition and competing interest with your agent. Decide what price and terms work for you."],["Consider the full offer","Review price, deposit, inclusions, exclusions, completion and possession dates. Understand the terms and deadlines before signing."],["Protect your due diligence","Discuss suitable financing, inspection, title and document-review conditions. Arrange professional inspections as needed."],["Negotiate with confidence","Your agent can help present terms, review counters and explain choices. An asking price or verbal discussion does not guarantee an agreement."],["Manage subject removal","Track each condition and deadline. Confirm the required information and financing before signing a subject removal or waiver."],["Know your commitments","An accepted agreement can create obligations. Ask your legal professional about applicable rescission rights, deadlines and consequences before removing conditions."]]},{"title":"Property transfer tax","intro":"In BC, property transfer tax is generally based on fair market value when ownership is registered.","items":[["First-time buyers","For qualifying homes up to $835,000, the first $500,000 of value is exempt (up to $8,000 in relief). Partial relief applies above $835,000 and below $860,000."],["Newly built homes","A qualifying newly built principal residence may be fully exempt up to $1.1 million, with partial relief above that and below $1.15 million."],["GST and other taxes","GST may apply to new homes. Rebates and additional taxes depend on the property and buyer."],["Confirm eligibility","Ask your lawyer or notary to verify current rules, ownership, occupancy and any additional taxes before completion."]]},{"title":"Budget for closing costs","intro":"Cash needed to buy a home is more than the down payment. Budget for upfront costs and ongoing ownership.","items":[["Due diligence costs","Home inspection, specialist reports and a lender appraisal if required. Budget for these even if a purchase does not complete."],["Legal and registration costs","Lawyer or notary fees, disbursements, title insurance if applicable, property transfer tax and GST when applicable."],["Closing adjustments","Property taxes, strata fees and other prepaid or outstanding amounts may be apportioned at completion. Your legal professional prepares a statement."],["Moving and setup","Home insurance, movers, utility connections, locks, cleaning, furnishings and immediate repairs."],["Ongoing ownership costs","Mortgage, property tax, insurance, strata fees, utilities, maintenance, repairs and an emergency reserve."],["Allow a cash cushion","Ask for quotes, an estimated closing statement and a reserve for unexpected expenses."]]},{"title":"Prepare for completion","intro":"From accepted offer to keys, stay organized and confirm your deadlines with your professional team.","items":[["Track dates and documents","Save the agreement, amendments and subject-removal dates. Confirm deposit instructions and keep a receipt."],["Confirm financing","Satisfy lender and contract requirements. Confirm the mortgage for the specific home before removing financing conditions."],["Prepare for signing","Coordinate funds, identification, documents, taxes and adjustments with your lawyer or notary. Verify payment instructions independently."],["Arrange insurance and utilities","Confirm the insurance start date, utilities, internet and any strata move-in bookings or fees."],["Complete and take possession","Confirm completion and possession dates separately, arrange keys and check property condition and included items as agreed."],["Keep your records","Save your closing statement, contracts, inspections, warranty documents and contact information. Plan repairs and routine maintenance."]]}]$guide$::jsonb;
 chosen_steps jsonb; opted boolean;
begin
 if new.source<>'QR poster - MLS email requested v234' or new.contact_id is null then return new; end if;
 select * into ev from public.open_house_events where id=new.event_id and user_id=new.owner_user_id and status='published';
 if not found or ev.sheet_path is null then return new; end if;
 -- Use the registered visitor's exact, owner-scoped CRM contact and honor previous opt-outs.
 if not exists(select 1 from public.crm_contacts where id=new.contact_id and user_id=new.owner_user_id and lower(btrim(email))=new.visitor_email) then return new; end if;
 if exists(select 1 from public.rv_mail_marketing_preferences where user_id=new.owner_user_id and recipient=new.visitor_email and unsubscribed_at is not null) then return new; end if;
 select public.rv235_personal_sender(new.owner_user_id) into sender_email;
 if sender_email is null then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.owner_user_id::text,146));
 -- Dedup and bound public-form abuse without dropping the historical 10-person cap onto a real open house.
 if exists(select 1 from public.rv_mail_schedule where open_house_checkin_id=new.id) then return new; end if;
 if (select count(*) from public.rv_oh_campaigns where user_id=new.owner_user_id and created_at>now()-interval '24 hours')>=100 then return new; end if;
 select * into cfg from public.rv_oh_campaign_settings where event_id=new.event_id and user_id=new.owner_user_id;
 addr:=coalesce(public.rv_oh_public_mailing_address(new.event_id),'');
 opted:=new.marketing_consent and length(btrim(addr)) between 10 and 500
  and exists(select 1 from public.crm_contacts where id=new.contact_id and user_id=new.owner_user_id and communication_consent='Opted in');
 -- A visitor requesting only the sheet gets exactly one enabled step. The welcome is not promotional.
 chosen_steps:=case when opted then standard_steps else (
  select jsonb_agg(case when ord=1 then x else jsonb_set(x,'{enabled}','false'::jsonb) end order by ord)
  from jsonb_array_elements(standard_steps) with ordinality as a(x,ord)
 ) end;
 insert into public.rv_oh_campaigns(checkin_id,event_id,user_id,contact_id,recipient,sender,steps,guide,mailing_address,guide_branding,automatic_requested_sheet)
 values(new.id,new.event_id,new.owner_user_id,new.contact_id,new.visitor_email,sender_email,chosen_steps,coalesce(cfg.guide,standard_guide),addr,'{"headshot":true,"agentLogo":true,"brokerageLogo":true}',true)
 on conflict(checkin_id) do nothing;
 return new;
exception when others then
 raise warning 'Automatic open house follow-up queue failed (SQLSTATE %)',SQLSTATE;
 return new;
end $function$;
revoke all on function public.rv_oh_auto_followup_v234() from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.rv_open_house_queue_thanks()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare ev public.open_house_events%rowtype; sender_email text;
begin
 -- The new requested-sheet trigger owns these registrations. No legacy duplicate.
 if new.source='QR poster - MLS email requested v234' then return new; end if;
 if not new.marketing_consent or new.contact_id is null then return new; end if;
 select * into ev from public.open_house_events where id=new.event_id and user_id=new.owner_user_id and auto_thank_you and status='published' and now() between starts_at - interval '1 hour' and ends_at + interval '1 hour';
 if not found then return new; end if;
 if not exists(select 1 from public.crm_contacts where id=new.contact_id and user_id=new.owner_user_id and lower(trim(email))=new.visitor_email and communication_consent='Opted in') then return new; end if;
 select public.rv235_personal_sender(new.owner_user_id) into sender_email;
 if sender_email is null then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.owner_user_id::text,146));
 if (select count(*) from public.rv_mail_schedule where user_id=new.owner_user_id and open_house_checkin_id is not null and created_at>now()-interval '24 hours')>=10 then return new; end if;
 insert into public.rv_mail_schedule(user_id,sender,recipient,subject,body,contact_id,due_at,open_house_checkin_id)
 values(new.owner_user_id,sender_email,new.visitor_email,'Thank you for visiting the open house','Thank you for visiting the open house at '||ev.address||'. If you have any questions about your visit, please reply to this email.'||E'\n\n'||ev.agent_name||E'\n'||ev.brokerage_name,new.contact_id,now(),new.id)
 on conflict do nothing;
 return new;
exception when others then
 -- A mail queue failure must not prevent visitor registration. Do not expose private error details to public callers.
 raise warning 'Open house thank-you queue failed (SQLSTATE %)', SQLSTATE;
 return new;
end $function$;
revoke all on function public.rv_open_house_queue_thanks() from public,anon,authenticated;

commit;

