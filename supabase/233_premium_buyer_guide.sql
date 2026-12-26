begin;
-- Existing four-chapter settings remain valid during rollout. New saves use seven chapters.
alter table public.rv_oh_campaign_settings drop constraint if exists rv_oh_campaign_settings_guide_check;
alter table public.rv_oh_campaign_settings add constraint rv_oh_campaign_settings_guide_check check (jsonb_typeof(guide)='array' and jsonb_array_length(guide) in (4,7));
alter table public.rv_oh_campaign_settings add column if not exists guide_branding jsonb not null default '{"headshot":false,"agentLogo":false,"brokerageLogo":true}'::jsonb;
alter table public.rv_oh_campaigns add column if not exists guide_branding jsonb not null default '{"headshot":false,"agentLogo":false,"brokerageLogo":true}'::jsonb;
-- Index the new campaign tables' foreign keys for account and contact removal.
create index if not exists rv_oh_campaign_settings_user on public.rv_oh_campaign_settings(user_id);
create index if not exists rv_oh_campaign_contact on public.rv_oh_campaigns(contact_id);
create index if not exists rv_oh_campaign_event on public.rv_oh_campaigns(event_id);
create or replace function public.rv_oh_enroll_campaign() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare v public.open_house_checkins%rowtype; cfg public.rv_oh_campaign_settings%rowtype;
begin
 if new.open_house_checkin_id is null then return new; end if;
 select * into v from public.open_house_checkins where id=new.open_house_checkin_id and owner_user_id=new.user_id and marketing_consent and contact_id=new.contact_id and visitor_email=new.recipient;
 if not found then return new; end if;
 -- Keep one enrollment across both paths, including after settings change.
 if exists(select 1 from public.rv_oh_campaigns where checkin_id=v.id) or exists(select 1 from public.rv_mail_schedule where open_house_checkin_id=v.id) then return null; end if;
 -- Same advisory lock as the pre-existing thank-you function.
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,146));
 if (select count(*) from public.rv_oh_campaigns where user_id=new.user_id and created_at>now()-interval '24 hours')+
    (select count(*) from public.rv_mail_schedule where user_id=new.user_id and open_house_checkin_id is not null and created_at>now()-interval '24 hours')>=10 then
   return null;
 end if;
 select * into cfg from public.rv_oh_campaign_settings where event_id=v.event_id and user_id=v.owner_user_id and enabled and enabled_since<=v.created_at;
 if not found then return new; end if;
 insert into public.rv_oh_campaigns(checkin_id,event_id,user_id,contact_id,recipient,sender,steps,guide,mailing_address,guide_branding)
 values(v.id,v.event_id,v.owner_user_id,v.contact_id,v.visitor_email,new.sender,cfg.steps,cfg.guide,cfg.mailing_address,cfg.guide_branding)
 on conflict(checkin_id) do nothing;
 return null;
end $$;
revoke all on function public.rv_oh_enroll_campaign() from public,anon,authenticated;
commit;
