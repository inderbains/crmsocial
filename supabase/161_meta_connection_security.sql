-- Requires migrations 018 and 147. Existing plaintext connections must reconnect.
BEGIN;
LOCK TABLE public.rv_meta_secret_tokens,public.rv_meta_page_tokens IN ACCESS EXCLUSIVE MODE;
-- Invalidate only legacy connections; never return/export their token values.
UPDATE public.rv_meta_connections c SET connection_status='needs_reauthorization'
WHERE EXISTS(SELECT 1 FROM public.rv_meta_secret_tokens t WHERE t.connection_id=c.id AND t.user_access_token NOT LIKE 'rv161.%')
OR EXISTS(SELECT 1 FROM public.rv_meta_assets a JOIN public.rv_meta_page_tokens t ON t.asset_id=a.id WHERE a.connection_id=c.id AND t.page_access_token NOT LIKE 'rv161.%');
UPDATE public.rv_meta_assets a SET status='inactive' WHERE EXISTS(SELECT 1 FROM public.rv_meta_connections c WHERE c.id=a.connection_id AND c.connection_status='needs_reauthorization');
DELETE FROM public.rv_meta_page_tokens t USING public.rv_meta_assets a,public.rv_meta_connections c WHERE t.asset_id=a.id AND a.connection_id=c.id AND c.connection_status='needs_reauthorization';
DELETE FROM public.rv_meta_secret_tokens t USING public.rv_meta_connections c WHERE t.connection_id=c.id AND c.connection_status='needs_reauthorization';
DELETE FROM public.rv_meta_oauth_states;
ALTER TABLE public.rv_meta_secret_tokens DROP CONSTRAINT IF EXISTS rv161_user_envelope;
ALTER TABLE public.rv_meta_secret_tokens ADD CONSTRAINT rv161_user_envelope CHECK(user_access_token ~ '^rv161\.[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]+={0,2}$');
ALTER TABLE public.rv_meta_page_tokens DROP CONSTRAINT IF EXISTS rv161_page_envelope;
ALTER TABLE public.rv_meta_page_tokens ADD CONSTRAINT rv161_page_envelope CHECK(page_access_token ~ '^rv161\.[A-Za-z0-9+/]{16}\.[A-Za-z0-9+/]+={0,2}$');
REVOKE ALL ON public.rv_meta_secret_tokens,public.rv_meta_page_tokens,public.rv_meta_oauth_states FROM PUBLIC,anon,authenticated;
GRANT ALL ON public.rv_meta_secret_tokens,public.rv_meta_page_tokens,public.rv_meta_oauth_states,public.rv_meta_connections,public.rv_meta_assets TO service_role;
CREATE OR REPLACE FUNCTION public.rv161_store_meta_connection(p_id uuid,p_owner uuid,p_scope text,p_brokerage uuid,p_meta_user text,p_name text,p_scopes text[],p_token text,p_expiry timestamptz,p_assets jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a jsonb; aid uuid;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_owner AND u.email_confirmed_at IS NOT NULL AND (u.banned_until IS NULL OR u.banned_until<=now())) OR EXISTS(SELECT 1 FROM public.office_agents o WHERE o.user_id=p_owner AND o.status='Inactive') THEN RAISE EXCEPTION 'Inactive owner'; END IF;
 IF NOT ((p_scope='agent' AND p_brokerage IS NULL) OR (p_scope='brokerage' AND p_brokerage IS NOT NULL AND public.rv147_admin(p_owner,p_brokerage))) THEN RAISE EXCEPTION 'Invalid scope'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,161));
 INSERT INTO public.rv_meta_connections(id,owner_user_id,connection_scope,brokerage_id,meta_user_id,meta_user_name,granted_scopes,connection_status,updated_at)
 VALUES(p_id,p_owner,p_scope,p_brokerage,p_meta_user,p_name,p_scopes,'connected',now())
 ON CONFLICT(id) DO UPDATE SET meta_user_name=excluded.meta_user_name,granted_scopes=excluded.granted_scopes,connection_status='connected',updated_at=now()
 WHERE rv_meta_connections.owner_user_id=p_owner AND rv_meta_connections.connection_scope=p_scope AND rv_meta_connections.brokerage_id IS NOT DISTINCT FROM p_brokerage AND rv_meta_connections.meta_user_id=p_meta_user;
 IF NOT FOUND THEN RAISE EXCEPTION 'Connection identity mismatch'; END IF;
 INSERT INTO public.rv_meta_secret_tokens(connection_id,user_access_token,expires_at,updated_at) VALUES(p_id,p_token,p_expiry,now())
 ON CONFLICT(connection_id) DO UPDATE SET user_access_token=excluded.user_access_token,expires_at=excluded.expires_at,updated_at=now();
 DELETE FROM public.rv_meta_page_tokens t USING public.rv_meta_assets x WHERE t.asset_id=x.id AND x.connection_id=p_id;
 UPDATE public.rv_meta_assets SET status='inactive' WHERE connection_id=p_id;
 FOR a IN SELECT value FROM jsonb_array_elements(p_assets) LOOP
  INSERT INTO public.rv_meta_assets(connection_id,asset_type,meta_asset_id,asset_name,status,extra,updated_at)
  VALUES(p_id,a->>'asset_type',a->>'meta_asset_id',a->>'asset_name',a->>'status',coalesce(a->'extra','{}'::jsonb),now())
  ON CONFLICT(connection_id,asset_type,meta_asset_id) DO UPDATE SET asset_name=excluded.asset_name,status=excluded.status,extra=excluded.extra,updated_at=now() RETURNING id INTO aid;
  IF a->>'asset_type'='facebook_page' AND a->>'token' IS NOT NULL THEN
   INSERT INTO public.rv_meta_page_tokens(asset_id,page_access_token) VALUES(aid,a->>'token');
  END IF;
 END LOOP;
 UPDATE public.rv_meta_assets SET is_default=false WHERE connection_id=p_id AND status<>'available';
END $$;
REVOKE ALL ON FUNCTION public.rv161_store_meta_connection(uuid,uuid,text,uuid,text,text,text[],text,timestamptz,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv161_store_meta_connection(uuid,uuid,text,uuid,text,text,text[],text,timestamptz,jsonb) TO service_role;
COMMIT;
