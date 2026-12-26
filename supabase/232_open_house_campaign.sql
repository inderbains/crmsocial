begin;
-- New, opt-in event settings. No backfill and no changes to existing accounting or mail tables.
create table if not exists public.rv_oh_campaign_settings (
 event_id uuid primary key references public.open_house_events(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 enabled boolean not null default false,
 mailing_address text not null check(length(mailing_address)<=500),
 steps jsonb not null check(jsonb_typeof(steps)='array' and jsonb_array_length(steps)=5),
 guide jsonb not null check(jsonb_typeof(guide)='array' and jsonb_array_length(guide)=4),
 enabled_since timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.rv_oh_campaigns (
 checkin_id uuid primary key references public.open_house_checkins(id) on delete cascade,
 event_id uuid not null references public.open_house_events(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 contact_id uuid not null references public.crm_contacts(id) on delete cascade,
 recipient text not null, sender text not null,
 steps jsonb not null, guide jsonb not null, mailing_address text not null,
 next_step smallint not null default 1 check(next_step between 1 and 5),
 status text not null default 'queued' check(status in ('queued','processing','completed','cancelled','failed','unknown')),
 due_at timestamptz not null default now(), created_at timestamptz not null default now(), claimed_at timestamptz,
 history jsonb not null default '[]'::jsonb,
 stop_reason text
);
create index if not exists rv_oh_campaign_due on public.rv_oh_campaigns(due_at) where status='queued';
create index if not exists rv_oh_campaign_owner on public.rv_oh_campaigns(user_id,event_id,created_at desc);
alter table public.rv_oh_campaign_settings enable row level security;
alter table public.rv_oh_campaigns enable row level security;
revoke all on public.rv_oh_campaign_settings,public.rv_oh_campaigns from public,anon,authenticated;
grant select,insert,update,delete on public.rv_oh_campaign_settings,public.rv_oh_campaigns to service_role;
-- Intercept ONLY the existing authorized automatic thank-you insertion for opted-in events.
-- The legacy trigger already checks contact ownership, consent, event window and sender.
-- Returning NULL skips the old job and prevents a duplicate first message.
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
 insert into public.rv_oh_campaigns(checkin_id,event_id,user_id,contact_id,recipient,sender,steps,guide,mailing_address)
 values(v.id,v.event_id,v.owner_user_id,v.contact_id,v.visitor_email,new.sender,cfg.steps,cfg.guide,cfg.mailing_address)
 on conflict(checkin_id) do nothing;
 return null;
end $$;
revoke all on function public.rv_oh_enroll_campaign() from public,anon,authenticated;
drop trigger if exists rv_oh_enroll_campaign on public.rv_mail_schedule;
create trigger rv_oh_enroll_campaign before insert on public.rv_mail_schedule for each row execute function public.rv_oh_enroll_campaign();
-- Exact account-scoped sender matching, including standard Name <address> headers.
create or replace function public.rv_oh_has_reply(p_user uuid,p_recipient text,p_since timestamptz)
returns boolean language sql stable security invoker set search_path=public,pg_temp as $$
 select exists(select 1 from public.rv182f_inbox where user_id=p_user and received_at>=p_since
 and lower(trim(coalesce(substring(sender from '<([^<>]+)>'),sender)))=lower(trim(p_recipient)))
$$;
revoke all on function public.rv_oh_has_reply(uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.rv_oh_has_reply(uuid,text,timestamptz) to service_role;
commit;
