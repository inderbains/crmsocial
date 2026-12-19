-- CI stubs for already-installed managed mail migrations. Use real 147 log schema.
ALTER TABLE public.rv_brokerage_mail_log ADD COLUMN body text;
ALTER TABLE public.rv_brokerage_mail_log ADD COLUMN provider_id text;
CREATE FUNCTION public.rv182g_brokerage_sender(p_user uuid,p_brokerage uuid) RETURNS TABLE(id uuid,email text,display_name text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT '90000000-0000-4000-8000-000000000001'::uuid,'office@orange.example'::text,'Orange Realty'::text
 WHERE p_brokerage='10000000-0000-4000-8000-000000000001' AND public.rv147_admin(p_user,p_brokerage)
$$;

ALTER TABLE public.brokerages ADD COLUMN address text NOT NULL DEFAULT '';
