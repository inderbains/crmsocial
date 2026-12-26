-- Synthetic fixture with the original deal guard and notification trigger.
ALTER TABLE public.deal_files ADD COLUMN rv_stage text, ADD COLUMN rv_deleted_at timestamptz,
 ADD COLUMN parent_listing_id uuid, ADD COLUMN rv_firm_date date, ADD COLUMN rv_completed_date date,
 ADD COLUMN rv_completion_letter uuid, ADD COLUMN rv_funds_verified boolean DEFAULT false,
 ADD COLUMN review_notes text NOT NULL DEFAULT '', ADD COLUMN updated_at timestamptz DEFAULT now(),
 ADD COLUMN listing_date date, ADD COLUMN contract_date date DEFAULT current_date,
 ADD COLUMN sale_price numeric DEFAULT 100, ADD COLUMN buyer_name text DEFAULT 'Buyer',
 ADD COLUMN seller_name text DEFAULT 'Seller', ADD COLUMN rv_post_firm_details_confirmed boolean DEFAULT true;
CREATE TABLE public.deal_documents(id uuid PRIMARY KEY,deal_id uuid);
CREATE TABLE public.listing_terms(deal_id uuid,expiry_date date);
CREATE TABLE public.deal_requirements(deal_id uuid,rv_required boolean,rv_waived boolean,verified boolean,document_id uuid);
CREATE FUNCTION public.can_review_deal(owner_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.brokerage_members m JOIN public.brokerage_members r ON r.brokerage_id=m.brokerage_id WHERE m.user_id=owner_id AND r.user_id=auth.uid() AND r.role='admin')
$$;
UPDATE public.deal_files SET review_status='Submitted',rv_stage='Sold' WHERE id IN
 ('90000000-0000-0000-0000-000000000007','90000000-0000-0000-0000-000000000001');
INSERT INTO public.deal_documents VALUES ('80000000-0000-0000-0000-000000000007','90000000-0000-0000-0000-000000000007');
INSERT INTO public.deal_requirements VALUES
 ('90000000-0000-0000-0000-000000000007',true,false,false,'80000000-0000-0000-0000-000000000007'),
 ('90000000-0000-0000-0000-000000000001',true,false,true,'80000000-0000-0000-0000-000000000001');
create table public.rv_transaction_notifications(id bigint generated always as identity primary key,deal_id uuid not null references public.deal_files(id),recipient_id uuid not null references auth.users(id),message text not null,created_at timestamptz not null default now(),read_at timestamptz);
create function public.rv_tx_notice(d public.deal_files, target text, msg text) returns void language plpgsql security definer set search_path='' as $$ begin
 insert into public.rv_transaction_notifications(deal_id,recipient_id,message) select d.id,recipient,msg from (select d.user_id recipient where target='agent' union select r.admin_id from public.transaction_reviewers r join public.brokerage_members m on m.user_id=r.admin_id and m.brokerage_id=d.brokerage_id and m.role='admin' where r.agent_id=d.user_id and target='office') s;
end $$;
revoke all on function public.rv_tx_notice(public.deal_files,text,text) from public,anon,authenticated;
create function public.rv_tx_notify_trigger() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if new.review_status is distinct from old.review_status then
  if new.review_status='Submitted' then perform public.rv_tx_notice(new,'office',new.kind||' submitted — '||coalesce(new.rv_stage,'Listing'));
  elsif new.review_status='Approved' then perform public.rv_tx_notice(new,'agent',new.kind||' approved');
  elsif new.review_status='Changes requested' and auth.uid()<>new.user_id then perform public.rv_tx_notice(new,'agent','Changes requested: '||new.review_notes); end if;
 end if;return new;end $$;
create trigger rv_tx_notify after update on public.deal_files for each row execute function public.rv_tx_notify_trigger();
create or replace function public.guard_deal_update() returns trigger language plpgsql set search_path='' as $$ begin
 if new.user_id<>old.user_id or new.kind<>old.kind or new.parent_listing_id is distinct from old.parent_listing_id then raise exception 'Transaction identity cannot change';end if;
 if current_user not in ('authenticated','anon') and current_setting('realvolt.lifecycle_rpc',true)='yes' then new.updated_at=now();return new;end if;
 if row(new.rv_stage,new.rv_firm_date,new.rv_completed_date,new.rv_completion_letter,new.rv_funds_verified) is distinct from row(old.rv_stage,old.rv_firm_date,old.rv_completed_date,old.rv_completion_letter,old.rv_funds_verified) then raise exception 'Use transaction lifecycle actions';end if;
 if auth.uid()=old.user_id then
  if old.rv_stage in ('Completed','Archived','Collapsed') then raise exception 'Finalized transaction details are locked';end if;
  if old.review_status not in ('Draft','Changes requested') then raise exception 'Submitted files are locked pending review'; end if;
  if new.review_status not in ('Draft','Submitted','Changes requested') or new.review_notes is distinct from old.review_notes then raise exception 'Only an assigned admin can review'; end if;
  if new.review_status='Submitted' then
   if not exists(select 1 from public.transaction_reviewers where agent_id=old.user_id) then raise exception 'No back-office admin assigned';end if;
   if not exists(select 1 from public.deal_documents where deal_id=old.id) then raise exception 'Attach at least one document before submission';end if;
   if new.kind='Listing' and (new.listing_date is null or not exists(select 1 from public.listing_terms t where t.deal_id=new.id and t.expiry_date>=new.listing_date)) then raise exception 'Enter listing and expiry dates';end if;
   if new.kind='Sale' and (new.contract_date is null or new.sale_price is null or new.sale_price<=0 or btrim(new.buyer_name)='' or btrim(new.seller_name)='') then raise exception 'Enter contract date, sale price, buyer and seller names';end if;
  end if;
 else
  if not public.can_review_deal(old.user_id) or old.review_status<>'Submitted' or new.review_status not in ('Approved','Changes requested') then raise exception 'Review not permitted'; end if;
  if (to_jsonb(new)-'review_status'-'review_notes'-'updated_at') is distinct from (to_jsonb(old)-'review_status'-'review_notes'-'updated_at') then raise exception 'Reviewers cannot alter agent details'; end if;
 end if;
 new.updated_at=now();return new;end $$;
CREATE OR REPLACE FUNCTION public.require_complete_deal() RETURNS trigger
 LANGUAGE plpgsql SET search_path='' AS $$ BEGIN
 IF NEW.review_status='Approved' AND OLD.review_status IS DISTINCT FROM 'Approved' THEN
  IF NOT EXISTS(SELECT 1 FROM public.deal_requirements WHERE deal_id=NEW.id AND rv_required AND NOT rv_waived)
   OR EXISTS(SELECT 1 FROM public.deal_requirements WHERE deal_id=NEW.id AND rv_required
    AND NOT rv_waived AND (NOT verified OR document_id IS NULL))
  THEN RAISE EXCEPTION 'Verify all mandatory compliance documents before approval, or record an authorized waiver';END IF;
 END IF;RETURN NEW;END $$;
CREATE OR REPLACE FUNCTION public.rv055_firm_approval_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW.kind='Sale' AND NEW.rv_stage='Sold' AND NEW.review_status='Approved'
    AND OLD.review_status IS DISTINCT FROM 'Approved'
    AND NOT COALESCE(NEW.rv_post_firm_details_confirmed,false) THEN
      RAISE EXCEPTION 'Save both lawyers, commission, GST and deposit details before approving firm sale';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS rv055_firm_approval_guard ON public.deal_files;
CREATE TRIGGER rv055_firm_approval_guard BEFORE UPDATE OF review_status ON public.deal_files
FOR EACH ROW EXECUTE FUNCTION public.rv055_firm_approval_guard();

CREATE TRIGGER deal_update BEFORE UPDATE ON public.deal_files FOR EACH ROW EXECUTE FUNCTION public.guard_deal_update();
CREATE TRIGGER require_complete_deal BEFORE UPDATE ON public.deal_files FOR EACH ROW EXECUTE FUNCTION public.require_complete_deal();
GRANT SELECT,UPDATE ON public.deal_files,public.deal_requirements TO authenticated;
GRANT SELECT ON public.deal_documents,public.listing_terms,public.transaction_reviewers TO authenticated;
