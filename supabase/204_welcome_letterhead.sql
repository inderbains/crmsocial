-- RealVolt 204: brokerage letterhead and designated welcome-letter manager.
-- Run after 188. No existing accepted document, membership, or mail job is changed.
BEGIN;
ALTER TABLE rv_onboarding_private.brand ADD COLUMN IF NOT EXISTS manager_name text NOT NULL DEFAULT '' CHECK (char_length(manager_name)<=150);
CREATE OR REPLACE FUNCTION public.rv188_mail_brand(p_brokerage uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('name',b.name,'address',coalesce(b.address,''),
  'color',coalesce(x.color,'#193e32'),'logo',coalesce(x.logo,''),'mime',coalesce(x.mime,''),
  'manager_override',coalesce(x.manager_name,''),
  'manager_name',coalesce(nullif(btrim(x.manager_name),''),a.manager_name,''))
 FROM public.brokerages b
 LEFT JOIN rv_onboarding_private.brand x ON x.brokerage_id=b.id
 LEFT JOIN LATERAL (
  -- Only infer a name when there is exactly one eligible administrator.
  -- Multiple administrators require an explicit letterhead manager selection.
  SELECT CASE WHEN count(*)=1 THEN nullif(btrim(min(p.full_name)),'') END AS manager_name
  FROM public.brokerage_members m
  LEFT JOIN public.agent_workspace_profiles p ON p.user_id=m.user_id
  WHERE m.brokerage_id=b.id AND m.role='admin' AND public.rv147_admin(m.user_id,b.id)
 ) a ON true
 WHERE b.id=p_brokerage
$$;
CREATE OR REPLACE FUNCTION public.rv204_letterhead_save(p_brokerage uuid,p_manager_name text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE n text:=btrim(coalesce(p_manager_name,''));
BEGIN
 IF auth.uid() IS NULL OR NOT public.rv147_admin(auth.uid(),p_brokerage) THEN RAISE EXCEPTION 'Brokerage access unavailable' USING ERRCODE='42501'; END IF;
 IF char_length(n)>150 OR n ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Enter a valid manager name'; END IF;
 INSERT INTO rv_onboarding_private.brand(brokerage_id,color,manager_name) VALUES(p_brokerage,'#193e32',n)
 ON CONFLICT(brokerage_id) DO UPDATE SET manager_name=excluded.manager_name,updated_at=now();
 RETURN public.rv188_mail_brand(p_brokerage);
END $$;
REVOKE ALL ON FUNCTION public.rv188_mail_brand(uuid),public.rv204_letterhead_save(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.rv188_mail_brand(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.rv204_letterhead_save(uuid,text) TO authenticated;
COMMIT;
