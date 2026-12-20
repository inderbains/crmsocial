SET ROLE service_role;
DO $$ DECLARE admin uuid:='21600000-0000-4000-8000-000000000001'; agent uuid:='21600000-0000-4000-8000-000000000005'; office uuid:='21610000-0000-4000-8000-000000000001'; other uuid:='21610000-0000-4000-8000-000000000002'; old text:='office-21610000000040008000000000000001@realvolt.ca'; short text:='example-office@realvolt.ca'; BEGIN
 IF NOT (public.rv218_brokerage_profile(admin,office,NULL)->>'canChoose')::boolean THEN RAISE EXCEPTION 'Generated address should be replaceable'; END IF;
 BEGIN PERFORM public.rv218_brokerage_profile(agent,office,'bad'); RAISE EXCEPTION 'Agent changed office address'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.rv218_brokerage_profile(admin,other,'bad'); RAISE EXCEPTION 'Cross brokerage change allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.rv218_brokerage_profile(admin,office,'private-address'); RAISE EXCEPTION 'Private address transferred'; EXCEPTION WHEN unique_violation THEN NULL; END;
 IF public.rv218_brokerage_profile(admin,office,'example-office')->>'email'<>short THEN RAISE EXCEPTION 'Claim failed'; END IF;
 IF (SELECT email FROM public.rv182g_brokerage_sender(admin,office))<>short THEN RAISE EXCEPTION 'Short sender not selected'; END IF;
 IF (public.rv218_brokerage_profile(admin,office,NULL)->>'canChoose')::boolean THEN RAISE EXCEPTION 'Claim can be changed unexpectedly'; END IF;
 IF public.rv182j_receive('21810000-0000-4000-8000-000000000001',ARRAY[old,short],'lawyer@example.test','Reply','Test',0)<>1 THEN RAISE EXCEPTION 'Aliases did not deduplicate'; END IF;
 IF public.rv182j_receive('21810000-0000-4000-8000-000000000002',ARRAY[old],'lawyer@example.test','Old address','Test',0)<>1 THEN RAISE EXCEPTION 'Old address reply lost'; END IF;
 IF (SELECT count(*) FROM public.rv182j_shared_inbox(admin,office))<>2 THEN RAISE EXCEPTION 'Shared inbox history broken'; END IF;
 IF EXISTS(SELECT 1 FROM public.rv182j_shared_inbox(agent,office)) OR EXISTS(SELECT 1 FROM public.rv182j_shared_inbox(admin,other)) THEN RAISE EXCEPTION 'Shared mail privacy broken'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT email FROM public.rv_managed_sender_identities WHERE user_id='21600000-0000-4000-8000-000000000001')<>'private-address@realvolt.ca' THEN RAISE EXCEPTION 'Private sender changed'; END IF;
 IF has_function_privilege('authenticated','public.rv218_brokerage_profile(uuid,uuid,text)','EXECUTE') OR has_table_privilege('authenticated','public.rv218_brokerage_reply_aliases','SELECT') THEN RAISE EXCEPTION 'Client privileges expanded'; END IF;
END $$;
SELECT 'PASS - shared mailbox alias, authorization and reply routing' AS result;
