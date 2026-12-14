BEGIN;
SET LOCAL lock_timeout='5s';
-- One-time migration. No accounts or mail are deleted. Provision on first use.
CREATE OR REPLACE FUNCTION public.rv182i_provision(p_user uuid,p_brokerage uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE existing_id uuid; total bigint; addr text; label text; scope_id uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_user AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) OR EXISTS(SELECT 1 FROM public.office_agents a WHERE a.user_id=p_user AND a.status='Inactive') THEN
  RAISE EXCEPTION 'Verified active account required' USING ERRCODE='42501';
 END IF;
 IF p_brokerage IS NOT NULL AND NOT public.rv147_admin(p_user,p_brokerage) THEN
  RAISE EXCEPTION 'Brokerage administrator required' USING ERRCODE='42501';
 END IF;
 scope_id:=coalesce(p_brokerage,p_user);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(scope_id::text,1821));
 SELECT count(*) INTO total FROM public.rv_managed_sender_identities s WHERE s.active AND ((p_brokerage IS NULL AND s.user_id=p_user) OR (p_brokerage IS NOT NULL AND s.brokerage_id=p_brokerage));
 IF total>1 THEN RAISE EXCEPTION 'Multiple active senders require review'; END IF;
 IF total=1 THEN
  SELECT s.id INTO existing_id FROM public.rv_managed_sender_identities s WHERE s.active AND ((p_brokerage IS NULL AND s.user_id=p_user) OR (p_brokerage IS NOT NULL AND s.brokerage_id=p_brokerage));
  RETURN existing_id;
 END IF;
 -- Never recreate a disabled identity or bypass an administrator's suspension.
 IF EXISTS(SELECT 1 FROM public.rv_managed_sender_identities s WHERE (p_brokerage IS NULL AND s.user_id=p_user) OR (p_brokerage IS NOT NULL AND s.brokerage_id=p_brokerage)) THEN RAISE EXCEPTION 'Mailbox disabled; contact support'; END IF;
 IF p_brokerage IS NULL THEN
  addr:='agent-'||replace(p_user::text,'-','')||'@realvolt.ca'; label:='RealVolt Realtor';
 ELSE
  SELECT left(trim(regexp_replace(b.name,'[^a-zA-Z0-9 ]',' ','g')),100) INTO label FROM public.brokerages b WHERE b.id=p_brokerage;
  IF coalesce(label,'')='' THEN label:='RealVolt Brokerage'; END IF;
  addr:='office-'||replace(p_brokerage::text,'-','')||'@realvolt.ca';
 END IF;
 INSERT INTO public.rv_managed_sender_identities(email,display_name,user_id,brokerage_id) VALUES(addr,label,CASE WHEN p_brokerage IS NULL THEN p_user ELSE NULL END,p_brokerage) RETURNING id INTO existing_id;
 RETURN existing_id;
END $$;
REVOKE ALL ON FUNCTION public.rv182i_provision(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv182i_provision(uuid,uuid) TO service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.rv182i_provision(uuid,uuid)','EXECUTE') OR has_function_privilege('anon','public.rv182i_provision(uuid,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected grants'; END IF;
 BEGIN
  PERFORM public.rv182i_provision('00000000-0000-0000-0000-000000000000',NULL);
  RAISE EXCEPTION 'Unexpected unauthorized provision';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
COMMIT;
SELECT 'PASS - self-service sender provisioning installed' AS result;
