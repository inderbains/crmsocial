-- RealVolt 227: explicitly enabled, consent-checked CRM email actions.
-- Requires CRM automation 023, mail 136, consent 149 and managed mailbox setup.
begin;
alter table public.rv_auto_steps drop constraint if exists rv_auto_steps_action_type_check;
alter table public.rv_auto_steps add constraint rv_auto_steps_action_type_check
  check (action_type in ('create_task','add_note','draft_email','send_email','wait'));
alter table public.rv_mail_outbox add column if not exists rv_auto_job_id uuid;
create unique index if not exists rv227_one_email_per_job on public.rv_mail_outbox(rv_auto_job_id);

-- A reservation is the irreversible dispatch boundary. Only the worker can reserve.
-- A previously reserved job is never automatically transmitted again, including
-- when Resend accepted it but the worker lost the response.
create or replace function public.rv227_reserve_auto_email(p_job uuid,p_to text,p_subject text,p_body text,p_sender text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.rv_auto_jobs%rowtype; prior public.rv_mail_outbox%rowtype; owner_id uuid; contact_id uuid; reserved uuid;
begin
 select * into j from public.rv_auto_jobs where id=p_job for update;
 if not found or j.status<>'processing' then return jsonb_build_object('state','blocked','reason','Job not claimed'); end if;
 select * into prior from public.rv_mail_outbox where rv_auto_job_id=p_job;
 if found then
   return jsonb_build_object('state','existing','id',prior.id,'status',prior.status);
 end if;
 select r.user_id,r.contact_id into owner_id,contact_id
 from public.rv_auto_runs r
 join public.rv_auto_steps s on s.id=j.step_id and s.workflow_id=r.workflow_id and s.user_id=r.user_id
 join public.rv_auto_workflows w on w.id=r.workflow_id and w.user_id=r.user_id
 join public.crm_contacts c on c.id=r.contact_id and c.user_id=r.user_id
 join auth.users u on u.id=r.user_id
 where r.id=j.run_id and r.user_id=j.user_id and r.status='running' and w.enabled
   and s.action_type='send_email' and c.communication_consent='Opted in'
   and lower(trim(c.email))=lower(trim(p_to)) and c.stage<>'Lost'
   and not (c.stage='Closed' and r.trigger_type='contact_created')
   and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
   and not exists (select 1 from public.rv_mail_marketing_preferences m where m.user_id=r.user_id and m.recipient=lower(trim(p_to)) and m.unsubscribed_at is not null)
 for share of r,s,w,c,u;
 if owner_id is null then return jsonb_build_object('state','blocked','reason','Workflow, contact, consent or recipient changed'); end if;
 reserved:=public.rv_mail_reserve(owner_id,p_to,p_subject,p_body,contact_id,p_sender);
 update public.rv_mail_outbox set rv_auto_job_id=p_job where id=reserved and user_id=owner_id;
 return jsonb_build_object('state','reserved','id',reserved);
end $$;
revoke all on function public.rv227_reserve_auto_email(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.rv227_reserve_auto_email(uuid,text,text,text,text) to service_role;
commit;
