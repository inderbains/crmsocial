import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {fillSmartForm,smartFormValues,emptyListingFormDetails,listingPropertyAddress,listingSellerNames,planListingSignatureSpots,isVerifiedMLSContract,requiredListingSigningRoles,missingListingSignatureRoles} from '../lib/rv271-smart-form-prefill.ts';
const one={...emptyListingFormDetails(),seller1:'Example Seller',propertyStreet:'Example Street',propertyCity:'Surrey',propertyHouse:'123'};
const three={...one,seller2:'Second Seller',seller3:'Third Seller'};
const deal=d=>({kind:'Listing',address:listingPropertyAddress(d),seller_name:listingSellerNames(d),client_name:listingSellerNames(d),rv277_listing_details:d,price:1000000,listing_date:'2027-01-01',listing_expiry_date:'2027-06-30'});
test('verified MLS original and populated PDF automatically position all required signing roles', {skip:!process.env.RV276_MLS_PDF},async()=>{
 const raw=readFileSync(process.env.RV276_MLS_PDF);
 assert.equal(await isVerifiedMLSContract(raw),true);
 for(const d of [deal(one),deal(three)]){
  const filled=await fillSmartForm(raw,'Listing',null,smartFormValues(d,'Realtor',{name:'Example Brokerage'}));
  assert.equal(await isVerifiedMLSContract(filled.bytes),true);
  const spots=await planListingSignatureSpots(filled.bytes,[],d,'Listing');
  assert.deepEqual(spots.map(s=>s.role),requiredListingSigningRoles(d));
  assert.equal(spots.length,d.rv277_listing_details.seller3?5:3);
  assert.ok(spots.every(s=>s.page===8&&s.kind==='Signature'&&s.x>=0&&s.y>=0&&s.x+s.w<=1&&s.y+s.h<=1));
  assert.deepEqual(missingListingSignatureRoles(d,spots),[]);
  assert.deepEqual(missingListingSignatureRoles(d,spots.slice(0,-1)),['Managing Broker']);
  assert.deepEqual(await planListingSignatureSpots(filled.bytes,spots,d,'Listing'),spots);
 }
});
test('unrecognized PDFs and non-listing categories never get automatic signing spots',async()=>{
 const pdf=await PDFDocument.create();for(let i=0;i<9;i++)pdf.addPage([612,792]);
 const raw=await pdf.save(),existing=[{id:'custom',role:'Seller 1',kind:'Signature',page:1,x:.2,y:.4}];
 assert.equal(await isVerifiedMLSContract(raw),false);
 assert.equal(await planListingSignatureSpots(raw,existing,deal(one),'Listing'),existing);
 assert.deepEqual(requiredListingSigningRoles({...deal(one),kind:'Sale'}),[]);
});
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('registry is admin-scoped, reads existing listing ids, and only discloses submitted or verified completed drafts',()=>{
 const api=source('app/api/listing-signing/route.ts'),panel=source('app/listing-signing-271.tsx'),workspace=source('app/realvolt-workspace.tsx');
 assert.match(api,/context\(req,office\)/);assert.match(api,/office&&url\.searchParams\.get\('registry'\)==='1'/);
 assert.match(api,/\.eq\('brokerage_id',brokerage\)\.eq\('kind','Listing'\)\.is\('rv_deleted_at',null\)\.in\('review_status',\['Submitted','Approved','Changes requested'\]\)/);
 assert.match(api,/parties\.some\(r=>r\.role==='realtor'\)/);assert.match(api,/parties\.some\(r=>r\.role==='broker'\)/);assert.match(api,/routes\.data\?\.some\(r=>r\.role==='realtor'\)/);assert.match(api,/routes\.data\?\.some\(r=>r\.role==='broker'\)/);assert.match(api,/recipients\.data\.some\(r=>r\.status!=='Signed'\)/);
 assert.match(api,/eligible\.get\(listing\.id\)/);assert.doesNotMatch(api,/from\('deal_files'\)\.(insert|upsert|update)/);
 assert.match(api,/e\.user_id!==u\.id/);assert.match(api,/createHash\('sha256'\)\.update\(bytes\)/);
 assert.match(workspace,/sectionView==='Listings'&&<ListingSigningPanel office registry\/>/);
 assert.match(panel,/rows\.filter\(row=>!registry\|\|row\.myTurn\)/);
});
test('listing history and file manifest remain tied to the original transaction',()=>{
 const tx=source('app/transactions.tsx'),sv=source('app/signvolt.tsx'),kit=source('app/smart-forms-116.tsx');
 assert.match(tx,/view==='Listings'\)return d\.kind==='Listing'/);
 assert.match(tx,/Original listing documents/);assert.match(tx,/linkedListingDocs\.some/);
 assert.match(sv,/Files in this signing request/);assert.match(sv,/document\.pages/);assert.match(sv,/Linked transaction:/);assert.match(sv,/Activity certificate/);
 assert.match(kit,/missingListingSignatureRoles\(latest,drafts\.flatMap/);assert.match(kit,/sequential:true/);
});

test('registry runtime: completed and submitted only, grouped by original listing; other brokerage and private drafts excluded',async()=>{
 const {stripTypeScriptTypes}=await import('node:module');
 const listing=(id,review_status='Draft',brokerage_id='office-a')=>({id,address:'Property '+id,kind:'Listing',user_id:'agent-a',brokerage_id,rv_deleted_at:null,rv_stage:null,transaction_number:1,mls_number:'',pid:'',client_name:'Example',seller_name:'Example',review_status});
 const complete='10000000-0000-0000-0000-000000000001',incomplete='10000000-0000-0000-0000-000000000002',second='10000000-0000-0000-0000-000000000003',foreign='10000000-0000-0000-0000-000000000004';
 const env=(id,deal_id,brokerage_id='office-a')=>({id,deal_id,user_id:'agent-a',brokerage_id,status:'Completed',title:'MLS',final_path:'agent-a/'+id+'/completed/test.pdf',final_sha256:'hash',document_number:'SV-1',documents:[{name:'MLS.pdf',pages:9}],created_at:'2027-01-01'});
 const route=(id,deal_id,role,brokerage_id='office-a')=>({envelope_id:id,deal_id,role,recipient_id:id+role,signer_user_id:role==='broker'?'admin-a':'agent-a',brokerage_id});
 const tables={brokerage_members:[{user_id:'admin-a',brokerage_id:'office-a',role:'admin'},{user_id:'agent-a',brokerage_id:'office-a',role:'agent'}],office_agents:[],deal_files:[listing('private'),listing('completed'),listing('submitted','Submitted'),listing('incomplete'),listing('foreign','Approved','office-b'),{...listing('deleted','Approved'),rv_deleted_at:'2027-01-01'}],rv271_listing_routes:[route(complete,'completed','realtor'),route(complete,'completed','broker'),route(second,'completed','realtor'),route(second,'completed','broker'),route(incomplete,'incomplete','broker'),route(foreign,'foreign','realtor','office-b'),route(foreign,'foreign','broker','office-b')],sign_envelopes:[env(complete,'completed'),env(second,'completed'),env(incomplete,'incomplete'),env(foreign,'foreign','office-b')],sign_recipients:[complete,second,incomplete,foreign].flatMap(id=>['realtor','broker','seller'].map(role=>({id:id+role,envelope_id:id,status:'Signed',signing_order:role==='seller'?1:role==='realtor'?2:3}))),rv271_board_settings:[],rv271_board_deliveries:[],rv_brokerage_mail_log:[],deal_documents:[]};
 let user='admin-a';
 class Query{
  constructor(table){this.rows=[...(tables[table]||[])];this.single=false}
  select(){return this} eq(k,v){this.rows=this.rows.filter(r=>r[k]===v);return this} is(k,v){return this.eq(k,v)}
  in(k,v){this.rows=this.rows.filter(r=>v.includes(r[k]));return this}
  order(){return this} range(a,b){this.rows=this.rows.slice(a,b+1);return this} limit(n){return this.range(0,n-1)}
  maybeSingle(){this.single=true;return this} then(resolve,reject){return Promise.resolve({data:this.single?this.rows[0]||null:this.rows,error:null}).then(resolve,reject)}
 }
 globalThis.__rv279Test={actor:async()=>({id:user}),db:()=>({from:t=>new Query(t),rpc:async()=>({data:user==='admin-a',error:null})}),emailOK:()=>true,brokerageSender:()=>{},sendBrokerage:()=>{throw Error('Unexpected email')},boundedJSON:r=>r.json()};
 try{
  const js=stripTypeScriptTypes(source('app/api/listing-signing/route.ts').replace(/import \{[^\n]+\} from '@\/lib\/[^']+';/g,''))+'\n';
  const api=await import('data:text/javascript;base64,'+Buffer.from('const {actor,db,emailOK,brokerageSender,sendBrokerage,boundedJSON}=globalThis.__rv279Test;\n'+js).toString('base64'));
  const response=await api.GET(new Request('https://example.test/api/listing-signing/?registry=1'));
  assert.equal(response.status,200);
  const result=await response.json();
  assert.deepEqual(result.listings.map(x=>x.id).sort(),['completed','submitted']);
  assert.equal(result.listings.find(x=>x.id==='completed').packages.length,2);
  user='agent-a';assert.equal((await api.GET(new Request('https://example.test/api/listing-signing/?registry=1'))).status,400);
 }finally{delete globalThis.__rv279Test;}
});
