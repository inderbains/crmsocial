CREATE TABLE public.rv_managed_sender_identities (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 email text NOT NULL UNIQUE,display_name text NOT NULL,
 user_id uuid REFERENCES auth.users(id),brokerage_id uuid REFERENCES public.brokerages(id),
 active boolean NOT NULL DEFAULT true,CHECK ((user_id IS NULL) <> (brokerage_id IS NULL))
);
CREATE TABLE public.rv182f_inbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,identity_id uuid,provider_id uuid,recipient text,sender text,subject text,body text,attachment_count integer,
 UNIQUE(identity_id,provider_id)
);
CREATE TABLE public.rv182f_domains (brokerage_id uuid PRIMARY KEY, provider_id uuid, state text, domain text);
INSERT INTO public.rv_managed_sender_identities(id,email,display_name,brokerage_id) VALUES
 ('21800000-0000-4000-8000-000000000001','office-21610000000040008000000000000001@realvolt.ca','Example Realty','21610000-0000-4000-8000-000000000001'),
 ('21800000-0000-4000-8000-000000000002','office-21610000000040008000000000000002@realvolt.ca','Other Realty','21610000-0000-4000-8000-000000000002');
INSERT INTO public.rv_managed_sender_identities(id,email,display_name,user_id) VALUES
 ('21800000-0000-4000-8000-000000000003','private-address@realvolt.ca','Personal','21600000-0000-4000-8000-000000000001');
