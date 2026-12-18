-- Run only against the isolated fixture, after 092b,092c,186,187.
UPDATE rv_clerk_membership_private.settings SET enabled=true;
-- The app role has RPC access, but not table, schema or obsolete-signature access.
DO $$ BEGIN
 ASSERT NOT has_schema_privilege('authenticated','rv_agreement_private','USAGE');
 ASSERT NOT has_function_privilege('authenticated','public.rv_clerk_accept_invitation_186(uuid,text,text,text,jsonb)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.rv_accept_invitation(uuid,text,text,text,jsonb)','EXECUTE');
 ASSERT NOT has_function_privilege('authenticated','public.accept_office_invitation(uuid,text,text,text)','EXECUTE');
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.rv_agreement_publish_187('30000000-0000-4000-8000-000000000001','Initial brokerage wording.',0);
 ASSERT r->>'version'='1';
 ASSERT r->>'document_text' LIKE '%Initial brokerage wording.%';
 BEGIN
  PERFORM public.rv_agreement_publish_187('30000000-0000-4000-8000-000000000001','Stale edit',0);
  RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Another version%'; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',false);
DO $$ BEGIN
 BEGIN PERFORM public.rv_agreements_list_187('30000000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.rv_agreement_publish_187('30000000-0000-4000-8000-000000000001','Unauthorized',1); RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
DO $$ DECLARE offer jsonb; BEGIN
 offer:=public.rv_agreement_invite_187('30000000-0000-4000-8000-000000000001');
 ASSERT offer->>'version'='1';
 ASSERT offer->>'document_text' LIKE '%Agent commission share: 80%%';
 PERFORM set_config('rv187.old_offer',offer->>'id',false);
 BEGIN
  PERFORM public.rv_clerk_accept_invitation_186('30000000-0000-4000-8000-000000000001','Agent A','','',public.rv_invitation_details('30000000-0000-4000-8000-000000000001'),(offer->>'id')::uuid,false);
  RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Explicit agreement%'; END;
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 ASSERT (public.rv_agreement_publish_187('30000000-0000-4000-8000-000000000001','Corrected brokerage wording.',1)->>'version')='2';
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
DO $$ DECLARE offer jsonb; t jsonb; result jsonb; history jsonb; BEGIN
 t:=public.rv_invitation_details('30000000-0000-4000-8000-000000000001');
 BEGIN
  PERFORM public.rv_clerk_accept_invitation_186('30000000-0000-4000-8000-000000000001','Agent A','','',t,current_setting('rv187.old_offer')::uuid,true);
  RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Agreement changed%'; END;
 offer:=public.rv_agreement_invite_187('30000000-0000-4000-8000-000000000001');
 result:=public.rv_clerk_accept_invitation_186('30000000-0000-4000-8000-000000000001','Agent A','555-0100','Licence A',t,(offer->>'id')::uuid,true);
 ASSERT result->>'state'='active';
 history:=public.rv_agreements_list_187('30000000-0000-4000-8000-000000000001');
 ASSERT jsonb_array_length(history)=1;
 ASSERT history->0->'acceptance'->>'signer_email'='agent-a@example.test';
 ASSERT history->0->'acceptance'->>'signer_name'='Agent A';
 ASSERT history->0->'acceptance'->>'accepted_at' IS NOT NULL;
 ASSERT history->0->>'document_text' LIKE '%Corrected brokerage wording.%';
 PERFORM set_config('rv187.original_doc',history->0->>'document_text',false);
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',false);
DO $$ BEGIN
 ASSERT (public.rv_agreement_publish_187('30000000-0000-4000-8000-000000000001','Amended clauses.',2)->>'version')='3';
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',false);
DO $$ DECLARE h jsonb; offer uuid; BEGIN
 h:=public.rv_agreements_list_187('30000000-0000-4000-8000-000000000001');offer:=(h->0->>'id')::uuid;
 ASSERT h->0->>'version'='3' AND h->0->'acceptance'='null'::jsonb;
 ASSERT h->1->>'document_text'=current_setting('rv187.original_doc');
 BEGIN PERFORM public.rv_agreement_accept_187('30000000-0000-4000-8000-000000000001',offer,'Agent A',false);RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Explicit agreement%'; END;
 ASSERT (public.rv_agreement_accept_187('30000000-0000-4000-8000-000000000001',offer,'Agent A',true)->'acceptance'->>'signer_name')='Agent A';
 -- Repeated acceptance is idempotent and never changes a receipt.
 PERFORM public.rv_agreement_accept_187('30000000-0000-4000-8000-000000000001',offer,'Different name',true);
 h:=public.rv_agreements_list_187('30000000-0000-4000-8000-000000000001');
 ASSERT h->0->'acceptance'->>'signer_name'='Agent A';
 ASSERT h->1->>'document_text'=current_setting('rv187.original_doc');
END $$;
SELECT set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000004',false);
DO $$ DECLARE o jsonb; t jsonb; BEGIN
 BEGIN PERFORM public.rv_agreements_list_187('30000000-0000-4000-8000-000000000001'); RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 o:=public.rv_agreement_invite_187('30000000-0000-4000-8000-000000000002');
 ASSERT o->>'version'='1'; ASSERT o->>'document_text' LIKE '%Other Realty%';
 t:=public.rv_invitation_details('30000000-0000-4000-8000-000000000002');
 PERFORM public.rv_accept_invitation('30000000-0000-4000-8000-000000000002','Agent B','','',t,(o->>'id')::uuid,true);
 ASSERT (public.rv_agreements_list_187('30000000-0000-4000-8000-000000000002')->0->'acceptance'->>'signer_name')='Agent B';
END $$;
RESET ROLE;
DO $$ BEGIN
 ASSERT (SELECT count(*) FROM rv_agreement_private.acceptances)=3;
 ASSERT (SELECT agent_split=80 AND monthly_software_fee=49 AND status='Active' AND accepted_at IS NOT NULL FROM public.office_agents WHERE id='30000000-0000-4000-8000-000000000001');
 BEGIN UPDATE rv_agreement_private.offers SET clauses='Tampered' WHERE profile_id='30000000-0000-4000-8000-000000000001';RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Agreement versions and acceptances are append-only%'; END;
 BEGIN DELETE FROM rv_agreement_private.acceptances;RAISE EXCEPTION 'expected failure';
 EXCEPTION WHEN OTHERS THEN ASSERT SQLERRM LIKE 'Agreement versions and acceptances are append-only%'; END;
END $$;
