begin;
alter table public.open_house_events add column if not exists auto_thank_you boolean not null default false;
alter table public.rv_mail_schedule add column if not exists open_house_checkin_id uuid references public.open_house_checkins(id) on delete cascade;
create unique index if not exists rv_mail_one_thanks_per_checkin on public.rv_mail_schedule(open_house_checkin_id) where open_house_checkin_id is not null;
create or replace function public.rv_open_house_queue_thanks() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ev public.open_house_events%rowtype; sender_email text;
begin
 if not new.marketing_consent or new.contact_id is null then return new; end if;
 select * into ev from public.open_house_events where id=new.event_id and user_id=new.owner_user_id and auto_thank_you and status='published' and now() between starts_at - interval '1 hour' and ends_at + interval '1 hour';
 if not found then return new; end if;
 if not exists(select 1 from public.crm_contacts where id=new.contact_id and user_id=new.owner_user_id and lower(trim(email))=new.visitor_email and communication_consent='Opted in') then return new; end if;
 select email into sender_email from public.rv_mail_connections where user_id=new.owner_user_id;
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
end $$;
revoke all on function public.rv_open_house_queue_thanks() from public,anon,authenticated;
drop trigger if exists rv_open_house_thank_you on public.open_house_checkins;
create trigger rv_open_house_thank_you after insert on public.open_house_checkins for each row execute function public.rv_open_house_queue_thanks();
commit;
