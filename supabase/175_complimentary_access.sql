BEGIN;
CREATE TABLE IF NOT EXISTS rv_platform_private.complimentary_access (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
 brokerage_id uuid UNIQUE REFERENCES public.brokerages(id) ON DELETE CASCADE,
 expires_on date, reason text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((user_id IS NOT NULL)::int+(brokerage_id IS NOT NULL)::int=1)
);
ALTER TABLE rv_platform_private.complimentary_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON rv_platform_private.complimentary_access FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.rv175_get_access(p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; b uuid; result jsonb;
BEGIN
 c:=public.rv_platform_management_context(p_user); b:=(c->>'brokerage_id')::uuid;
 SELECT jsonb_build_object('individual',(SELECT to_jsonb(a) FROM rv_platform_private.complimentary_access a WHERE a.user_id=p_user),'brokerage',(SELECT to_jsonb(a) FROM rv_platform_private.complimentary_access a WHERE a.brokerage_id=b),'today',(now() AT TIME ZONE 'America/Vancouver')::date) INTO result;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.rv175_set_access(p_user uuid,p_scope text,p_action text,p_months integer,p_expiry date,p_reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE c jsonb; b uuid; u uuid; old_row rv_platform_private.complimentary_access; d date; today date:=(now() AT TIME ZONE 'America/Vancouver')::date;
BEGIN
 c:=public.rv_platform_management_context(p_user);
 IF (c->>'owner')::boolean THEN RAISE EXCEPTION 'Platform owner protected'; END IF;
 IF p_scope='brokerage' THEN b:=(c->>'brokerage_id')::uuid; IF b IS NULL THEN RAISE EXCEPTION 'No brokerage'; END IF;
 ELSIF p_scope='individual' THEN u:=p_user; ELSE RAISE EXCEPTION 'Invalid scope'; END IF;
 IF length(btrim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Enter reason (5–500 characters)'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(coalesce(b,u)::text,175));
 SELECT * INTO old_row FROM rv_platform_private.complimentary_access WHERE user_id=u OR brokerage_id=b FOR UPDATE;
 IF p_action='revoke' THEN DELETE FROM rv_platform_private.complimentary_access WHERE user_id=u OR brokerage_id=b;
 ELSE
 IF p_action='permanent' THEN d:=NULL;
 ELSIF p_action='date' THEN d:=p_expiry; IF d IS NULL OR d<=today THEN RAISE EXCEPTION 'Expiry must be after today'; END IF;
 ELSIF p_action IN ('grant','extend') THEN
 IF p_months IS NULL OR p_months NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'Invalid duration'; END IF;
 IF p_action='extend' AND old_row.id IS NOT NULL AND old_row.expires_on IS NULL THEN RAISE EXCEPTION 'Already permanent'; END IF;
 d:=((CASE WHEN p_action='extend' THEN greatest(today,coalesce(old_row.expires_on,today)) ELSE today END)+make_interval(months=>p_months))::date;
 ELSE RAISE EXCEPTION 'Invalid action'; END IF;
 IF old_row.id IS NOT NULL THEN UPDATE rv_platform_private.complimentary_access SET expires_on=d,reason=btrim(p_reason),updated_at=now() WHERE id=old_row.id;
 ELSE INSERT INTO rv_platform_private.complimentary_access(user_id,brokerage_id,expires_on,reason) VALUES(u,b,d,btrim(p_reason)); END IF;
 END IF;
 INSERT INTO rv_platform_private.audit(actor_id,action) VALUES(auth.uid(),'Complimentary access '||p_action||' / '||p_scope||' / '||coalesce(b,u)::text||' / '||coalesce(d::text,'none')||' / '||btrim(p_reason));
 RETURN public.rv175_get_access(p_user);
END $$;
REVOKE ALL ON FUNCTION public.rv175_get_access(uuid),public.rv175_set_access(uuid,text,text,integer,date,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.rv175_get_access(uuid),public.rv175_set_access(uuid,text,text,integer,date,text) TO authenticated;
COMMIT;
