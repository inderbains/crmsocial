-- All synthetic fixtures are rolled back. Does not contact a provider or send mail.
begin;
do $test$
declare
 a uuid:=gen_random_uuid(); u uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid(); stranger uuid:=gen_random_uuid();
 b uuid:=gen_random_uuid(); other_b uuid:=gen_random_uuid(); provider uuid:=gen_random_uuid(); msg uuid:=gen_random_uuid();
 suffix text:=replace(gen_random_uuid()::text,'-',''); d text; private_addr text; office_addr text; base_addr text; blocked boolean; cfg jsonb;
begin
 d:='rv235-'||suffix||'.example.test'; private_addr:='agent@'||d; office_addr:='sharedbox@'||d; base_addr:='rv235-'||suffix||'-u@realvolt.ca';
 insert into auth.users(id,email,email_confirmed_at,aud,role,raw_app_meta_data,raw_user_meta_data) values
 (a,'admin@'||d,now(),'authenticated','authenticated','{}','{}'),(u,'agent@'||d,now(),'authenticated','authenticated','{}','{}'),
 (peer,'peer@'||d,now(),'authenticated','authenticated','{}','{}'),(stranger,'stranger@'||d,now(),'authenticated','authenticated','{}','{}');
 insert into public.brokerages(id,name) values(b,'RV235 test brokerage'),(other_b,'RV235 test other brokerage');
 insert into public.brokerage_members(user_id,brokerage_id,role) values(a,b,'admin'),(u,b,'agent'),(peer,b,'agent'),(stranger,other_b,'agent');
 insert into public.rv_managed_sender_identities(user_id,email,display_name) values(a,'rv235-'||suffix||'-a@realvolt.ca','Test Admin'),(u,base_addr,'Test Agent'),(peer,'rv235-'||suffix||'-p@realvolt.ca','Test Peer'),(stranger,'rv235-'||suffix||'-s@realvolt.ca','Test Stranger');
 insert into public.rv_managed_sender_identities(brokerage_id,email,display_name) values(b,'rv235-'||suffix||'-b@realvolt.ca','Test Office');
 cfg:=public.rv235_admin_agent_mailboxes(a,b);
 if cfg->>'domain' is not null or (cfg->>'ready')::boolean then raise exception 'domain missing case failed'; end if;
 insert into public.rv182f_domains(brokerage_id,domain,ownership_token,provider_id,state) values(b,d,'rv-'||suffix,provider,'verified');
 insert into public.rv182k_custom_senders(brokerage_id,provider_id,email,status,enabled,key_id,key_ciphertext) values(b,provider,office_addr,'ready',false,gen_random_uuid(),'synthetic-ciphertext');
 assert public.rv235_assign_agent_mailbox(a,b,u,'agent'), 'assign denied';
 assert (public.rv235_agent_domain_settings(u)->>'email')=private_addr;
 assert public.rv235_personal_sender(u)=base_addr;
 assert public.rv235_agent_domain_route(u) is null;
 blocked:=false;
 begin perform public.rv235_assign_agent_mailbox(a,b,stranger,'stranger'); exception when others then blocked:=true; end;
 assert blocked,'foreign member eligible';
 blocked:=false;
 begin perform public.rv235_assign_agent_mailbox(peer,b,peer,'peer'); exception when others then blocked:=true; end;
 assert blocked,'non-admin assigned';
 blocked:=false;
 begin perform public.rv235_assign_agent_mailbox(a,b,peer,'agent'); exception when others then blocked:=true; end;
 assert blocked,'duplicate address assigned';
 blocked:=false;
 begin perform public.rv235_assign_agent_mailbox(a,b,peer,'sharedbox'); exception when others then blocked:=true; end;
 assert blocked,'shared address assigned';
 assert public.rv235_toggle_agent_mailbox(u,true);
 assert public.rv235_personal_sender(u)=private_addr,'selected sender mismatch';
 assert (public.rv235_agent_domain_route(u)->>'email')=private_addr;
 assert not (public.rv235_agent_domain_settings(u)?'key_ciphertext');
 assert public.rv182n_pending_receive(array[private_addr]);
 insert into public.rv182n_receiving_approval(domain,provider_id) values(d,provider);
 assert not public.rv182n_pending_receive(array[private_addr]);
 assert exists(select 1 from public.rv182n_custom_receive_candidates(array[private_addr]) x where x.owner_id=u and x.brokerage_id is null and x.email=private_addr);
 assert exists(select 1 from public.rv182n_custom_receive_candidates(array[office_addr]) x where x.brokerage_id=b and x.email=office_addr);
 assert not exists(select 1 from public.rv182n_custom_receive_candidates(array['unknown@'||d]));
 assert public.rv182n_receive(msg,array[]::text[],array[private_addr],'sender@example.test','Synthetic test','No external delivery.',0)=1;
 assert exists(select 1 from public.rv182f_inbox where provider_id=msg and user_id=u and recipient=private_addr);
 assert not exists(select 1 from public.rv182j_brokerage_inbox where provider_id=msg);
 assert public.rv235_toggle_agent_mailbox(u,false);
 assert public.rv235_personal_sender(u)=base_addr;
 assert exists(select 1 from public.rv182n_custom_receive_candidates(array[private_addr]));
 assert public.rv235_revoke_agent_mailbox(a,b,u);
 assert not exists(select 1 from public.rv182n_custom_receive_candidates(array[private_addr]));
 blocked:=false;
 begin perform public.rv235_assign_agent_mailbox(a,b,peer,'agent'); exception when others then blocked:=true; end;
 assert blocked,'retired address reassigned';
 assert public.rv235_assign_agent_mailbox(a,b,u,'agent');
 assert public.rv235_toggle_agent_mailbox(u,true);
 delete from public.brokerage_members where user_id=u;
 assert public.rv235_agent_domain_route(u) is null;
 assert exists(select 1 from public.rv235_agent_mailboxes where user_id=u and revoked_at is not null and not enabled);
 assert not exists(select 1 from public.rv182n_custom_receive_candidates(array[private_addr]));
 assert not has_table_privilege('authenticated','public.rv235_agent_mailboxes','SELECT');
 assert not has_function_privilege('authenticated','public.rv235_agent_domain_route(uuid)','EXECUTE');
 raise notice 'RV235 fixture passed';
end $test$;
rollback;
