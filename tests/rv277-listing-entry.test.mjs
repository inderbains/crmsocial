import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {emptyListingFormDetails,cleanListingFormDetails,listingDetailsForDeal,listingPropertyAddress,listingSellerNames,expandLegacyListingAddress,smartFormValues,fillSmartForm,reviewDocumentDetails,selectedDocumentPatch} from '../lib/rv271-smart-form-prefill.ts';
const one={...emptyListingFormDetails(),seller1:'Alex Example',propertyUnit:'201',propertyHouse:'1234',propertyStreet:'Example',propertyType:'Avenue',propertyDirection:'NE',propertyCity:'Surrey',propertyPostal:'V3S 0A1',sellerUnit:'3',sellerAddress:'456 Example Road',sellerCity:'Surrey',sellerProvince:'BC',sellerPostal:'V3S 0A1',sellerPhone:'604-555-0100',sellerCell:'604-555-0101',otherPids:'987-654-321',saleTerms:'Cash'};
const three={...one,seller2:'Sam Example',seller3:'Taylor Example'};
const asDeal=d=>({kind:'Listing',address:listingPropertyAddress(d),seller_name:listingSellerNames(d),client_name:listingSellerNames(d),buyer_name:'',rv277_listing_details:d,pid:'123-456-789',legal_description:'LOT 1 PLAN 2',price:1250000,listing_date:'2027-01-01',listing_expiry_date:'2027-06-30'});
const brokerage={name:'Example Realty',address:'123 Example Road, Surrey, BC V3S 0A1'};
test('one seller by default, optional sellers persist separately and canonical identity stays complete',()=>{
 const deal=asDeal(one);assert.equal(listingSellerNames(one),'Alex Example');assert.equal(listingDetailsForDeal(deal).seller2,'');
 const all=asDeal(three);assert.equal(all.client_name,'Alex Example; Sam Example; Taylor Example');
 assert.deepEqual(listingDetailsForDeal(all),three);
 assert.equal(all.address,'201 - 1234 Example Avenue NE, Surrey, V3S 0A1');
 const values=smartFormValues(all,'Example Agent',brokerage);
 assert.equal(values['Seller legal name 1'],'Alex Example');
 assert.equal(values['Seller legal name 2'],'Sam Example');
 assert.equal(values['Seller legal name 3'],'Taylor Example');
 assert.equal(values['Seller mailing address'],'3 - 456 Example Road');
 assert.equal(values['Property house number'],'1234');
 assert.equal(values['Property street name'],'Example');
 assert.equal(values['Property street type'],'Avenue');
 assert.equal(values['Property street direction'],'NE');
 assert.equal(values['Seller cell'],'604-555-0101');
 assert.equal(values['Other PIDs'],'987-654-321');assert.equal(values['Sale terms'],'Cash');
});
test('legacy listing stays intact; changed aggregate prevents stale owner or property details',()=>{
 const legacy={...asDeal(one),rv277_listing_details:null,address:'101 Old Avenue, Surrey, BC V3S 0A1',client_name:'Original & Other',seller_name:'Original & Other'};
 const d=listingDetailsForDeal(legacy);assert.equal(d.seller1,'Original & Other');assert.equal(d.seller2,'');
 assert.equal(d.addressMode,'legacy');assert.equal(listingPropertyAddress(d),legacy.address);
 const expanded=expandLegacyListingAddress(d);assert.equal(expanded.propertyStreet,'101 Old Avenue');assert.equal(expanded.propertyCity,'Surrey');assert.equal(expanded.propertyPostal,'V3S 0A1');
 const changed=listingDetailsForDeal({...asDeal(three),seller_name:'Replacement Person',client_name:'Replacement Person',address:'Updated address'});
 assert.equal(changed.seller1,'Replacement Person');assert.equal(changed.sellerPhone,'');assert.equal(changed.seller2,'');assert.equal(changed.addressMode,'legacy');assert.equal(changed.legacyAddress,'Updated address');assert.equal(changed.otherPids,'');
 assert.equal(cleanListingFormDetails({seller1:'  Example ',extra:'ignored'}).seller1,'Example');
 assert.equal('extra' in cleanListingFormDetails({extra:'ignored'}),false);
});
test('split owner fields are reviewed as one complete seller identity, not competing partial names',async()=>{
 const d=asDeal(three),pdf=await PDFDocument.create(),page=pdf.addPage([612,792]),form=pdf.getForm();
 for(const [i,name] of ['seller_name','seller_name_2','seller_name_3'].entries())form.createTextField('rv276_mls_'+name).addToPage(page,{x:30,y:700-i*30,width:400,height:20});
 const initial=await fillSmartForm(await pdf.save(),'Listing',null,smartFormValues(d,'Agent',brokerage));
 assert.equal((await reviewDocumentDetails([{title:'MLS',bytes:initial.bytes,category:'Listing'}],d)).rows.length,0);
 const edited=await PDFDocument.load(initial.bytes);edited.getForm().getTextField('rv276_mls_seller_name_2').setText('Updated Example');
 const review=await reviewDocumentDetails([{title:'MLS',bytes:await edited.save(),category:'Listing'}],d);
 assert.equal(review.rows.length,1);assert.equal(review.rows[0].source,'Seller name');assert.equal(review.rows[0].choices[0].value,'Alex Example; Updated Example; Taylor Example');
 const patch=selectedDocumentPatch(review,{'Seller name':review.rows[0].choices[0].key},d);
 assert.equal(patch.seller_name,'Alex Example; Updated Example; Taylor Example');assert.equal(patch.client_name,patch.seller_name);
});
test('actual MLS contract fills structured owner and property blanks, leaves commission and absent sellers blank',{skip:!process.env.RV276_MLS_PDF},async()=>{
 const raw=readFileSync(process.env.RV276_MLS_PDF);
 for(const details of [one,three]){
  const d=asDeal(details),result=await fillSmartForm(raw,'Listing',null,smartFormValues(d,'Agent',brokerage)),pdf=await PDFDocument.load(result.bytes),f=pdf.getForm();
  const value=n=>f.getTextField('rv276_mls_'+n).getText()||'';
  assert.equal(pdf.getPageCount(),9);assert.equal(f.getFields().length,45);
  assert.equal(value('seller_name'),details.seller1);assert.equal(value('seller_name_2'),details.seller2);assert.equal(value('seller_name_3'),details.seller3);
  assert.equal(value('property_unit'),'201');assert.equal(value('property_house'),'1234');assert.equal(value('property_street_name'),'Example');
  assert.equal(value('property_street_type'),'Avenue');assert.equal(value('property_street_direction'),'NE');assert.equal(value('property_city'),'Surrey');assert.equal(value('property_postal'),'V3S 0A1');
  assert.equal(value('seller_address'),'3 - 456 Example Road');assert.equal(value('seller_phone'),'604-555-0100');assert.equal(value('other_pids'),'987-654-321');
  assert.equal(value('property_address'),d.address);assert.equal(value('sale_terms'),'Cash');assert.equal(value('listing_expiry_date'),'2027-06-30');
  for(const field of f.getFields().filter(x=>x.getName().includes('_commission_'))){assert.equal(field.getText(),undefined);assert.equal(field.isReadOnly(),false);}
  assert.equal((await reviewDocumentDetails([{title:'MLS',bytes:result.bytes,category:'Listing'}],d)).rows.length,0);
 }
});
test('listing-only UI has add/remove sellers; sales stay on existing branch and third sign spot is supported',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),tx=read('app/transactions.tsx'),listing=read('app/listing-form-277.tsx'),kit=read('app/smart-forms-116.tsx'),sql=read('supabase/277_listing_form_details.sql');
 assert.match(listing,/details\.seller3\?3:details\.seller2\?2:1/);
 assert.match(listing,/count<3&&<button[^>]+/);assert.match(listing,/Add seller/);assert.match(listing,/removeSeller/);
 assert.match(tx,/editing\.kind==='Listing'\?<ListingForm/);assert.match(tx,/values\.client_name=names;values\.seller_name=names;values\.rv277_listing_details=details/);
 assert.match(kit,/role==='Seller 3'\?listingPeople\.seller3/);
 assert.match(sql,/add column if not exists rv277_listing_details jsonb/);assert.match(sql,/kind = 'Listing'/);assert.doesNotMatch(sql,/disable row level security|drop policy/i);
});
