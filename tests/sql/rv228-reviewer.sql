DO $$ BEGIN
 if (select admin_id from public.transaction_reviewers where agent_id='00000000-0000-0000-0000-000000000001') is distinct from '00000000-0000-0000-0000-000000000002'::uuid then raise exception 'Missing sole-admin recovery'; end if;
 if (select admin_id from public.transaction_reviewers where agent_id='00000000-0000-0000-0000-000000000004') is distinct from '00000000-0000-0000-0000-000000000005'::uuid then raise exception 'Configured reviewer not restored'; end if;
 if exists(select 1 from public.transaction_reviewers where agent_id in ('00000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-000000000007')) then raise exception 'Ambiguous or self review assigned'; end if;
 if (select admin_id from public.transaction_reviewers where agent_id='00000000-0000-0000-0000-000000000008') is distinct from '00000000-0000-0000-0000-000000000002'::uuid then raise exception 'Stale cross-brokerage reviewer not repaired'; end if;
 if has_function_privilege('authenticated','public.rv228_repair_reviewer(uuid)','EXECUTE') then raise exception 'Unrestricted reviewer repair'; end if;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000007',true);
 if public.rv228_ensure_file_reviewer('90000000-0000-0000-0000-000000000007') then raise exception 'Self reviewer possible'; end if;
 begin
  perform public.rv228_ensure_file_reviewer('90000000-0000-0000-0000-000000000001');
  raise exception 'Cross-account repair allowed';
 exception when raise_exception then
  if SQLERRM <> 'Transaction unavailable' then raise; end if;
 end;
 perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 if not public.rv228_ensure_file_reviewer('90000000-0000-0000-0000-000000000001') then raise exception 'Own valid file unexpectedly blocked'; end if;
 if exists(select 1 from public.deal_files where review_status<>'Draft') then raise exception 'Migration changed review status'; end if;
END $$;
