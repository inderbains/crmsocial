BEGIN;
SET LOCAL lock_timeout='5s';
CREATE OR REPLACE FUNCTION public.rv182g_brokerage_sender(p_user uuid,p_brokerage uuid)
RETURNS TABLE(id uuid,email text,display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT s.id,s.email,s.display_name FROM public.rv_managed_sender_identities s
 WHERE s.active AND s.brokerage_id=p_brokerage AND s.user_id IS NULL
 AND public.rv147_admin(p_user,p_brokerage)
 ORDER BY s.email;
$$;
REVOKE ALL ON FUNCTION public.rv182g_brokerage_sender(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182g_brokerage_sender(uuid,uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.rv182g_reserve_brokerage(p_user uuid,p_brokerage uuid,p_sender text,p_recipient text,p_subject text,p_request uuid,p_profile uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE result uuid;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_brokerage::text,147));
 IF NOT public.rv147_admin(p_user,p_brokerage) THEN RAISE EXCEPTION 'Brokerage authorization changed'; END IF;
 IF p_profile IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM public.rv182g_brokerage_sender(p_user,p_brokerage) s WHERE s.email=p_sender) THEN RAISE EXCEPTION 'Sender unavailable'; END IF;
 ELSE
  IF p_sender <> 'notifications@realvolt.ca' OR NOT EXISTS(SELECT 1 FROM public.office_agents a WHERE a.id=p_profile AND a.brokerage_id=p_brokerage AND a.status='Invited' AND a.user_id IS NULL AND lower(trim(a.email))=lower(trim(p_recipient))) THEN RAISE EXCEPTION 'Invitation authorization changed'; END IF;
 END IF;
 IF (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE brokerage_id=p_brokerage AND created_at>now()-interval '1 hour')>=20 OR (SELECT count(*) FROM public.rv_brokerage_mail_log WHERE brokerage_id=p_brokerage AND created_at>now()-interval '1 day')>=100 THEN RAISE EXCEPTION 'Shared mailbox limit reached'; END IF;
 INSERT INTO public.rv_brokerage_mail_log(brokerage_id,actor_id,sender,recipient,subject,request_id) VALUES(p_brokerage,p_user,p_sender,p_recipient,p_subject,p_request) RETURNING id INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.rv182g_reserve_brokerage(uuid,uuid,text,text,text,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182g_reserve_brokerage(uuid,uuid,text,text,text,uuid,uuid) TO service_role;
create or replace function public.rv_open_house_queue_thanks() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ev public.open_house_events%rowtype; sender_email text;
begin
 if not new.marketing_consent or new.contact_id is null then return new; end if;
 select * into ev from public.open_house_events where id=new.event_id and user_id=new.owner_user_id and auto_thank_you and status='published' and now() between starts_at - interval '1 hour' and ends_at + interval '1 hour';
 if not found then return new; end if;
 if not exists(select 1 from public.crm_contacts where id=new.contact_id and user_id=new.owner_user_id and lower(trim(email))=new.visitor_email and communication_consent='Opted in') then return new; end if;
 select s.email into sender_email from public.rv_managed_sender_identities s join auth.users u on u.id=s.user_id where s.user_id=new.owner_user_id and s.active and s.email='info@realvolt.ca' and s.user_id='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4'::uuid and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()) and not exists(select 1 from public.office_agents a where a.user_id=s.user_id and a.status='Inactive');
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
REVOKE ALL ON FUNCTION public.rv_open_house_queue_thanks() FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.rv182g_brokerage_sender(uuid,uuid)','EXECUTE') OR has_function_privilege('anon','public.rv182g_reserve_brokerage(uuid,uuid,text,text,text,uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected client grants'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182g_brokerage_sender('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000')) THEN RAISE EXCEPTION 'Unknown admin authorized'; END IF;
END $$;
COMMIT;
SELECT 'PASS - managed brokerage mail and Open House sender routing installed' AS result;
