BEGIN;
SET LOCAL lock_timeout='5s';
-- Record the transport atomically when a NEW request becomes Sent. Existing requests are unchanged.
CREATE TABLE IF NOT EXISTS public.rv182m_signvolt_transport (
 envelope_id uuid PRIMARY KEY REFERENCES public.sign_envelopes(id) ON DELETE CASCADE,
 owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 sender text NOT NULL,
 sender_copy text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.rv182m_signvolt_transport ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rv182m_signvolt_transport FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.rv182m_signvolt_transport TO service_role;
CREATE OR REPLACE FUNCTION public.rv182m_sign_begin(envelope uuid,source_hash text,prepared_file text,prepared_hash text,from_email text,signers jsonb,expected_revision integer,p_owner uuid,p_copy text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.sign_envelopes e JOIN auth.users u ON u.id=e.user_id WHERE e.id=envelope AND e.user_id=p_owner AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=lower(p_copy) AND (u.banned_until IS NULL OR u.banned_until<=now())) THEN RAISE EXCEPTION 'Invalid sender'; END IF;
 IF NOT public.sign_begin_send(envelope,source_hash,prepared_file,prepared_hash,from_email,signers,expected_revision) THEN RETURN false; END IF;
 INSERT INTO public.rv182m_signvolt_transport(envelope_id,owner_id,sender,sender_copy) VALUES(envelope,p_owner,from_email,lower(p_copy));
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.rv182m_sign_begin(uuid,text,text,text,text,jsonb,integer,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182m_sign_begin(uuid,text,text,text,text,jsonb,integer,uuid,text) TO service_role;
DO $$ BEGIN
 IF has_table_privilege('authenticated','public.rv182m_signvolt_transport','SELECT') OR has_table_privilege('anon','public.rv182m_signvolt_transport','SELECT') OR has_function_privilege('authenticated','public.rv182m_sign_begin(uuid,text,text,text,text,jsonb,integer,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected client grant'; END IF;
END $$;
create or replace function public.rv_open_house_queue_thanks() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare ev public.open_house_events%rowtype; sender_email text;
begin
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
end $$;
REVOKE ALL ON FUNCTION public.rv_open_house_queue_thanks() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.rv182m_attachment_message(p_user uuid,p_message uuid,p_shared boolean)
RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE found_provider uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) OR EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive') THEN RETURN NULL; END IF;
 IF p_shared THEN
 SELECT m.provider_id INTO found_provider FROM public.rv182j_brokerage_inbox m JOIN public.rv_managed_sender_identities s ON s.id=m.identity_id AND s.brokerage_id=m.brokerage_id AND s.active WHERE m.id=p_message AND public.rv147_admin(p_user,m.brokerage_id);
 ELSE
 SELECT m.provider_id INTO found_provider FROM public.rv182f_inbox m JOIN public.rv_managed_sender_identities s ON s.id=m.identity_id AND s.user_id=m.user_id AND s.active WHERE m.id=p_message AND m.user_id=p_user;
 END IF;
 RETURN found_provider;
END $$;
REVOKE ALL ON FUNCTION public.rv182m_attachment_message(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182m_attachment_message(uuid,uuid,boolean) TO service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.rv182m_attachment_message(uuid,uuid,boolean)','EXECUTE') OR has_function_privilege('anon','public.rv182m_attachment_message(uuid,uuid,boolean)','EXECUTE') OR public.rv182m_attachment_message('00000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-000000000000',false) IS NOT NULL THEN RAISE EXCEPTION 'Unexpected attachment grant'; END IF;
END $$;
COMMIT;
SELECT 'PASS - managed SignVolt transport installed; live sending stays disabled' AS result;
