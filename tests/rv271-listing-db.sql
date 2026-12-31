-- Disposable PostgreSQL integration fixture. No production data or outbound services.
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,email_confirmed_at timestamptz,banned_until timestamptz);
CREATE TABLE public.brokerages(id uuid PRIMARY KEY);
CREATE TABLE public.brokerage_members(brokerage_id uuid,user_id uuid,role text);
CREATE TABLE public.office_agents(user_id uuid,brokerage_id uuid,status text,reviewer_id uuid);
CREATE TABLE public.deal_files(id uuid PRIMARY KEY,user_id uuid,brokerage_id uuid,kind text,rv_deleted_at timestamptz);
CREATE TABLE public.sign_envelopes(id uuid PRIMARY KEY,user_id uuid,brokerage_id uuid,deal_id uuid,status text,revision int,sequential boolean,expires_at timestamptz,title text,final_path text,final_sha256 text);
CREATE TABLE public.sign_recipients(id uuid PRIMARY KEY,envelope_id uuid REFERENCES public.sign_envelopes(id),name text,email text,signing_order int,status text DEFAULT 'Waiting');
CREATE TABLE public.rv_signvolt_notifications(user_id uuid,envelope_id uuid,signer_id uuid,event_key text UNIQUE,event_type text CHECK(event_type IN ('opened','signed','completed')),title text,signer_name text);
-- Minimal fixture of the existing revision-checked transport RPC: real route
-- migration and triggers below execute against actual Postgres, not a JS mock.
CREATE FUNCTION public.rv182m_sign_begin(envelope uuid,source_hash text,prepared_file text,prepared_hash text,from_email text,signers jsonb,expected_revision int,p_owner uuid,p_copy text)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.sign_envelopes WHERE id=envelope AND revision=expected_revision AND status='Draft' AND user_id=p_owner) THEN RETURN false; END IF;
 FOR r IN SELECT value FROM jsonb_array_elements(signers) LOOP
  INSERT INTO public.sign_recipients(id,envelope_id,name,email,signing_order) VALUES((r->>'id')::uuid,envelope,r->>'name',r->>'email',(r->>'order')::int);
 END LOOP;
 UPDATE public.sign_envelopes SET status='Sent' WHERE id=envelope;
 RETURN true;
END $$;
\ir ../supabase/271_listing_signing_board.sql
DO $$
DECLARE
 a uuid:='10000000-0000-0000-0000-000000000001'; b uuid:='10000000-0000-0000-0000-000000000002'; other uuid:='10000000-0000-0000-0000-000000000003';
 office uuid:='20000000-0000-0000-0000-000000000001'; otheroffice uuid:='20000000-0000-0000-0000-000000000002';
 deal uuid:='30000000-0000-0000-0000-000000000001'; env uuid:='40000000-0000-0000-0000-000000000001';
 seller uuid:='50000000-0000-0000-0000-000000000001'; realtor uuid:='50000000-0000-0000-0000-000000000002'; broker uuid:='50000000-0000-0000-0000-000000000003';
 signers jsonb;
BEGIN
 INSERT INTO auth.users VALUES(a,'agent@example.test',now(),NULL),(b,'broker@example.test',now(),NULL),(other,'other@example.test',now(),NULL);
 INSERT INTO public.brokerages VALUES(office),(otheroffice);
 INSERT INTO public.brokerage_members VALUES(office,a,'agent'),(office,b,'admin'),(otheroffice,other,'admin');
 INSERT INTO public.office_agents VALUES(a,office,'Active',b),(b,office,'Active',NULL);
 INSERT INTO public.deal_files VALUES(deal,a,office,'Listing',NULL);
 INSERT INTO public.sign_envelopes VALUES(env,a,office,deal,'Draft',0,true,now()+interval '2 days','Test listing',NULL,NULL);
 signers:=jsonb_build_array(jsonb_build_object('id',seller,'name','Test seller','email','seller@example.test','order',1),jsonb_build_object('id',realtor,'name','Test agent','email','agent@example.test','order',2,'internal_role','realtor','internal_user_id',a),jsonb_build_object('id',broker,'name','Test broker','email','broker@example.test','order',3,'internal_role','broker','internal_user_id',b));
 BEGIN
  PERFORM public.rv271_begin_listing_send(env,'source','prepared','hash','agent@example.test',jsonb_set(jsonb_set(signers,'{2,internal_user_id}',to_jsonb(other)),'{2,email}','"other@example.test"'),0,a,'agent@example.test');
  RAISE EXCEPTION 'cross-tenant route unexpectedly allowed';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'Invalid verified listing signing role' THEN RAISE; END IF;
 END;
 IF NOT public.rv271_begin_listing_send(env,'source','prepared','hash','agent@example.test',signers,0,a,'agent@example.test') THEN RAISE EXCEPTION 'route send failed'; END IF;
 IF (SELECT count(*) FROM public.rv271_listing_routes WHERE envelope_id=env)<>2 OR EXISTS(SELECT 1 FROM public.rv_signvolt_notifications) THEN RAISE EXCEPTION 'premature notification or route count'; END IF;
 UPDATE public.sign_recipients SET status='Signed' WHERE id=seller;
 IF NOT EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE event_type='ready' AND user_id=a AND signer_id=realtor) OR EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE user_id=b) THEN RAISE EXCEPTION 'incorrect first handoff'; END IF;
 UPDATE public.sign_recipients SET status='Signed' WHERE id=realtor;
 IF NOT EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE event_type='ready' AND user_id=b AND signer_id=broker) THEN RAISE EXCEPTION 'incorrect broker handoff'; END IF;
 UPDATE public.sign_recipients SET status='Signed' WHERE id=broker;
 UPDATE public.sign_envelopes SET status='Completed',final_path='test.pdf',final_sha256=repeat('a',64) WHERE id=env;
 IF NOT EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE event_type='board' AND user_id=b) OR EXISTS(SELECT 1 FROM public.rv_signvolt_notifications WHERE user_id=other) THEN RAISE EXCEPTION 'incorrect board readiness'; END IF;
 IF has_table_privilege('authenticated','public.rv271_listing_routes','SELECT') OR has_table_privilege('anon','public.rv271_board_settings','SELECT') OR has_function_privilege('authenticated','public.rv271_begin_listing_send(uuid,text,text,text,text,jsonb,integer,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'private route exposed'; END IF;
END $$;
