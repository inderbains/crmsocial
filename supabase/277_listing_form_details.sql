-- RV277: structured MLS listing details. Optional and backward compatible.
-- Existing transaction row/role policies and lifecycle guards remain unchanged.
begin;
alter table public.deal_files
  add column if not exists rv277_listing_details jsonb;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.deal_files'::regclass
      and conname = 'rv277_listing_details_shape'
  ) then
    alter table public.deal_files add constraint rv277_listing_details_shape
      check (
        rv277_listing_details is null
        or (
          kind = 'Listing'
          and jsonb_typeof(rv277_listing_details) = 'object'
          and octet_length(rv277_listing_details::text) <= 20000
          and (rv277_listing_details - array[
            'seller1','seller2','seller3','sellerUnit','sellerAddress','sellerCity',
            'sellerProvince','sellerPostal','sellerPhone','sellerCell','addressMode',
            'legacyAddress','propertyUnit','propertyHouse','propertyStreet','propertyType',
            'propertyDirection','propertyCity','propertyPostal','otherPids','saleTerms'
          ]::text[]) = '{}'::jsonb
          and not jsonb_path_exists(rv277_listing_details, '$.* ? (@.type() != "string")')
        )
      );
  end if;
end $$;
comment on column public.deal_files.rv277_listing_details is
  'Optional MLS listing form owner/contact and address components; protected by the existing transaction policies.';
commit;
