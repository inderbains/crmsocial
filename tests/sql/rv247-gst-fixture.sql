-- Disposable fixture only; test the exact production trigger code without live data.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
CREATE TABLE public.deal_files(id integer primary key, kind text, gst_rate numeric default 5, listing_commission numeric default 0, selling_commission numeric default 0, notes text);
CREATE TABLE public.agent_deal_charges(id integer primary key, category text, description text, amount numeric, gst numeric, rv220_plan_fee boolean default false);
CREATE TABLE public.office_agents(id integer primary key, fee_gst_rate numeric default 5, monthly_office_fee numeric default 0, monthly_software_fee numeric default 0, monthly_board_fee numeric default 0, commission_gst_rate numeric default 0, notes text);
CREATE TABLE public.agent_monthly_bills(id integer primary key, category text, amount numeric, gst numeric, status text default 'Outstanding');
INSERT INTO public.deal_files(id,kind,gst_rate,listing_commission) VALUES (1,'Sale',0,100);
INSERT INTO public.agent_deal_charges VALUES(1,'Office fee','historical fee',100,0,false);
INSERT INTO public.agent_monthly_bills(id,category,amount,gst) VALUES(1,'Office fee',100,0);
