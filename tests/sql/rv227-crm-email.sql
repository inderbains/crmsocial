-- Real migrations, no live email provider.
insert into auth.users values('10000000-0000-0000-0000-000000000001','agent@example.test',now(),null);
insert into public.rv_auto_workflows(id,user_id,name,trigger_type,enabled) values
 ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Buyer test','contact_created',true);
insert into public.rv_auto_steps(id,user_id,workflow_id,position,action_type,config) values
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',1,'send_email','{}');
insert into public.crm_contacts(id,user_id,full_name,email,communication_consent) values
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Test Contact','client@example.test','Opted in');
update public.rv_auto_jobs set status='processing';
DO $$ DECLARE job uuid; result jsonb; BEGIN
 select id into job from public.rv_auto_jobs limit 1;
 if job is null then raise exception 'Enrollment missing'; end if;
 if has_function_privilege('authenticated','public.rv227_reserve_auto_email(uuid,text,text,text,text)','execute') then raise exception 'Client reservation possible'; end if;
 result:=public.rv227_reserve_auto_email(job,'other@example.test','Test','Body','agent@realvolt.ca');
 if result->>'state'<>'blocked' then raise exception 'Changed recipient not blocked'; end if;
 update public.crm_contacts set communication_consent='Opted out';
 result:=public.rv227_reserve_auto_email(job,'client@example.test','Test','Body','agent@realvolt.ca');
 if result->>'state'<>'blocked' then raise exception 'Opt-out not blocked'; end if;
 update public.crm_contacts set communication_consent='Opted in';
 insert into public.rv_mail_marketing_preferences(user_id,recipient,unsubscribed_at) values('10000000-0000-0000-0000-000000000001','client@example.test',now());
 result:=public.rv227_reserve_auto_email(job,'client@example.test','Test','Body','agent@realvolt.ca');
 if result->>'state'<>'blocked' then raise exception 'Unsubscribe not blocked'; end if;
 delete from public.rv_mail_marketing_preferences;
 update public.rv_auto_workflows set enabled=false;
 result:=public.rv227_reserve_auto_email(job,'client@example.test','Test','Body','agent@realvolt.ca');
 if result->>'state'<>'blocked' then raise exception 'Paused workflow not blocked'; end if;
 update public.rv_auto_workflows set enabled=true;
 result:=public.rv227_reserve_auto_email(job,'client@example.test','Test','Body','agent@realvolt.ca');
 if result->>'state'<>'reserved' then raise exception 'Eligible contact not reserved: %',result; end if;
 result:=public.rv227_reserve_auto_email(job,'client@example.test','Test','Body','agent@realvolt.ca');
 if result->>'state'<>'existing' or (select count(*) from public.rv_mail_outbox where rv_auto_job_id=job)<>1 then raise exception 'Duplicate dispatch reservation'; end if;
END $$;
