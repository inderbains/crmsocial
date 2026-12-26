begin;
-- Open House automatic follow-up: explicit request for the MLS sheet and optional,
-- separately recorded marketing consent. New UI marker activates this path only.
alter table public.open_house_events add column if not exists followup_mailing_address text not null default '' check (length(followup_mailing_address)<=500);
alter table public.rv_oh_campaigns add column if not exists automatic_requested_sheet boolean not null default false;

create or replace function public.rv_oh_public_mailing_address(p_event_id uuid)
returns text language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(nullif(btrim(e.followup_mailing_address),''),(
  select case when count(*)=1 then nullif(btrim(min(b.address)),'') end
  from public.brokerage_members m join public.brokerages b on b.id=m.brokerage_id
  where m.user_id=e.user_id and lower(btrim(b.name))=lower(btrim(e.brokerage_name))
 ),'') from public.open_house_events e where e.id=p_event_id
$$;
revoke all on function public.rv_oh_public_mailing_address(uuid) from public,anon,authenticated;
grant execute on function public.rv_oh_public_mailing_address(uuid) to service_role;
create or replace function public.get_public_open_house(p_event_id uuid)
returns jsonb language sql stable security definer set search_path=public,pg_temp as $$
 select jsonb_build_object('title',title,'address',address,'city',city,
 'starts_at',starts_at,'ends_at',ends_at,'timezone',timezone,
 'agent_name',agent_name,'agent_email',agent_email,'agent_phone',agent_phone,
 'brokerage_name',brokerage_name,'cover_path',cover_path,
 'followup_mailing_address',public.rv_oh_public_mailing_address(id))
 from public.open_house_events where id=p_event_id and status='published' limit 1
$$;

create or replace function public.rv_oh_auto_followup_v234() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $fn$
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
 select CASE WHEN coalesce(d.enabled,false) THEN d.email ELSE s.email END into sender_email
 from public.rv_managed_sender_identities s join auth.users u on u.id=s.user_id
 left join public.rv182k2_personal_domains d on d.user_id=s.user_id
 where s.user_id=new.owner_user_id and s.active and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and not exists(select 1 from public.office_agents a where a.user_id=s.user_id and a.status='Inactive')
 and (not coalesce(d.enabled,false) or (d.state='verified' and d.sender_state='ready' and not exists(select 1 from public.brokerage_members bm where bm.user_id=s.user_id)))
 and (select count(*) from public.rv_managed_sender_identities i where i.user_id=s.user_id and i.active)=1;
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
end $fn$;
revoke all on function public.rv_oh_auto_followup_v234() from public,anon,authenticated;
drop trigger if exists rv_oh_auto_followup_v234 on public.open_house_checkins;
create trigger rv_oh_auto_followup_v234 after insert on public.open_house_checkins for each row execute function public.rv_oh_auto_followup_v234();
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
 select CASE WHEN coalesce(d.enabled,false) THEN d.email ELSE s.email END into sender_email
 from public.rv_managed_sender_identities s join auth.users u on u.id=s.user_id
 left join public.rv182k2_personal_domains d on d.user_id=s.user_id
 where s.user_id=new.owner_user_id and s.active and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
 and not exists(select 1 from public.office_agents a where a.user_id=s.user_id and a.status='Inactive')
 and (not coalesce(d.enabled,false) or (d.state='verified' and d.sender_state='ready' and not exists(select 1 from public.brokerage_members bm where bm.user_id=s.user_id)))
 and (select count(*) from public.rv_managed_sender_identities i where i.user_id=s.user_id and i.active)=1;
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
end $function$
;
revoke all on function public.rv_open_house_queue_thanks() from public,anon,authenticated;
commit;

