import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {readReviewedClosingPacket} from '../supabase/functions/_shared/closing-packet-217.mjs';
let source=fs.readFileSync(new URL('../supabase/functions/closing-packet/index.ts',import.meta.url),'utf8')
 .replace("import {createClient} from 'npm:@supabase/supabase-js@2.89.0';","const createClient=()=>globalThis.__closingDB;");
for(const path of ['calculations.mjs','pdf.mjs','closing-brand-218.mjs','closing-letterhead-218.mjs','closing-packet-217.mjs']){
 source=source.replaceAll("'../_shared/"+path+"'",JSON.stringify(new URL('../supabase/functions/_shared/'+path,import.meta.url).href));
}
let handler;
globalThis.Deno={serve:fn=>{handler=fn},env:{get:key=>({SUPABASE_URL:'https://test.example.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only',RV_MAIL_ORIGIN:'https://mail.example.invalid',RV_MAIL_BRIDGE_SECRET:'test-only'})[key]}};
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const dealId='00000000-0000-4000-8000-000000000001',officeId='00000000-0000-4000-8000-000000000002';
const deal={id:dealId,user_id:'agent',brokerage_id:officeId,kind:'Sale',rv_stage:'Sold',review_status:'Approved',address:'Test property',buyer_name:'Buyer',seller_name:'Seller',completion_date:'2026-12-01',sale_price:1000000,representation:'selling',listing_commission:0,selling_commission:15000,deposit_amount:50000,deposit_holder:'other_brokerage',deposit_brokerage:'Realty B',gst_rate:5,seller_lawyer:{name:'Seller Lawyer',email:'seller@example.com',firm:'Law Firm',address:'Surrey'},buyer_lawyer:{name:'Buyer Lawyer',email:'buyer@example.com',firm:'Buyer Law Firm',address:'Surrey',phone:'6045550100'}};
const samplePDF=Buffer.from('%PDF-1.7\nsynthetic fixture');
function setup({role='admin',brokerage=officeId,assigned='admin',status='Approved',stage='Sold',authorizationError=false,dealPatch={},providerFailure=false}={}){
 const calls=[],rpc=[],packets=[],uploads=[],objects=new Map(),logs=[];
 const rows={
  deal_files:[{...deal,review_status:status,rv_stage:stage,...dealPatch}],
  brokerages:[{id:officeId,name:'Realty A',phone:'6045550100',address:'Surrey'}],
  office_document_templates:[],
  deal_documents:[
   {id:'other-deal-doc',deal_id:'other-deal',name:'Other.pdf',path:'other/other.pdf'},
   {id:'private-doc',deal_id:dealId,name:'FINTRAC identity.pdf',path:'agent/private.pdf'},
   {id:'ordinary-doc',deal_id:dealId,name:'Contract.pdf',path:'agent/contract.pdf'},
   {id:'generated-doc',deal_id:dealId,name:'Commission statement.pdf',path:'rv-system/'+dealId+'/completion/commission-reference.pdf'}
  ],
  deal_requirements:[{deal_id:dealId,document_id:'private-doc',label:'FINTRAC identity verification',verified:true},{deal_id:dealId,document_id:'ordinary-doc',label:'Signed purchase and sale contract',verified:true}],
  office_ledger:[{id:'receipt',deal_id:dealId,brokerage_id:officeId,account_id:'trust',amount:50000,entry_date:'2026-10-01',reverses_id:null}],
  office_bank_accounts:[{id:'trust',brokerage_id:officeId,kind:'Trust'}],
  closing_deliveries:logs
 };
 for(const p of ['agent/private.pdf','agent/contract.pdf'])objects.set('transaction-files/'+p,new Blob([samplePDF]));
 const ok=data=>({data,error:null});
 const db={auth:{getUser:async token=>token==='valid'?ok({user:{id:'admin'}}):{data:{user:null},error:{message:'Invalid'}}},
 from:table=>{
  if(!Object.hasOwn(rows,table))throw Error('Unexpected table '+table);
  let filters=[],max=Infinity,patch=null;
  const selected=()=>rows[table].filter(row=>filters.every(fn=>fn(row))).slice(0,max);
  const read=()=>{const matches=selected();if(patch)matches.forEach(row=>Object.assign(row,patch));return ok(matches)};
  const q={select:()=>q,eq:(k,v)=>{filters.push(row=>row[k]===v);return q},neq:(k,v)=>{filters.push(row=>row[k]!==v);return q},in:(k,vs)=>{filters.push(row=>vs.includes(row[k]));return q},limit:n=>{max=n;return q},
   single:async()=>{const data=selected();return data.length===1?ok(data[0]):{data:null,error:{message:'Expected one result'}}},
   maybeSingle:async()=>{const data=selected();return data.length<=1?ok(data[0]||null):{data:null,error:{message:'Expected at most one result'}}},
   insert:async value=>{rows[table].push(value);return ok(value)},update:value=>{patch=value;return q},then:(okFn,errFn)=>Promise.resolve(read()).then(okFn,errFn)};
  return q;
 },
 rpc:async(name,args)=>{
  rpc.push({name,args});
  if(name==='rv230_can_prepare_closing'){assert.deepEqual(args,{p_deal:dealId,p_actor:'admin'});return authorizationError?{data:null,error:{message:'Authorization unavailable'}}:ok(role==='admin'&&brokerage===officeId&&assigned==='admin')}
  if(name==='rv188_mail_brand'){assert.equal(args.p_brokerage,officeId);return ok({color:'#193e32'})}
  if(name==='rv219_register_closing_pdf'){assert.equal(args.p_deal,dealId);assert.equal(args.p_actor,'admin');assert.ok(logs.some(log=>log.status==='accepted'&&log.request_key===args.p_request));assert.match(args.p_digest,/^[a-f0-9]{64}$/);return ok(true)}
  throw Error('Unexpected RPC '+name);
 },
 storage:{from:bucket=>({
  upload:async(path,bytes,options)=>{const key=bucket+'/'+path;assert.equal(options.upsert,false);if(objects.has(key))return {error:{message:'Already exists'}};objects.set(key,new Blob([bytes]));uploads.push(key);return ok({path})},
  download:async path=>objects.has(bucket+'/'+path)?ok(objects.get(bucket+'/'+path)):{data:null,error:{message:'Missing'}}
 })}};
 globalThis.__closingDB=db;
 const original=globalThis.fetch;globalThis.fetch=async(url,options)=>{
  assert.equal(url,'https://mail.example.invalid/api/rv-mail/brokerage/closing/');
  assert.equal(options.headers['x-rv-mail-secret'],'test-only');assert.equal(options.headers.Authorization,'Bearer valid');
  const body=JSON.parse(options.body);assert.equal(body.deal_id,dealId);calls.push(body);
  if(body.action==='lookup')return new Response(JSON.stringify({email:'office@example.com'}),{status:200});
  assert.equal(body.action,'send');const log=logs.find(l=>l.request_key===body.key);assert.ok(log);
  const packet=await readReviewedClosingPacket(db,log,officeId,dealId);packets.push(packet);
  return new Response(JSON.stringify(providerFailure?{error:'Test provider failure'}:{id:'provider-1'}),{status:providerFailure?502:200});
 };
 return {calls,rpc,packets,uploads,logs,sends:()=>calls.filter(c=>c.action==='send').length,restore:()=>{globalThis.fetch=original}};
}
const request=(body,auth='Bearer valid')=>new Request('https://test.example.invalid/functions/closing-packet',{method:'POST',headers:{...(auth?{Authorization:auth}:{}),'Content-Type':'application/json'},body:JSON.stringify({action:'preview',side:'seller',deal_id:dealId,...body})});
const expectStatus=async(response,status)=>{const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body};
test('Closing endpoint rejects unauthenticated calls',async()=>{const mock=setup();try{await expectStatus(await handler(request({},'')),401);await expectStatus(await handler(request({},'Bearer bad')),401);assert.equal(mock.calls.length,0)}finally{mock.restore()}});
test('Agents, cross-brokerage admins and unassigned admins cannot prepare or send',async()=>{for(const opts of [{role:'agent'},{brokerage:'office-B'},{assigned:'different-admin'}]){const mock=setup(opts);try{for(const action of ['preview','send'])await expectStatus(await handler(request({action})),403);assert.equal(mock.calls.length,0);assert.equal(mock.uploads.length,0)}finally{mock.restore()}}});
test('Authorization RPC failure denies closing before lookup or storage',async()=>{const mock=setup({authorizationError:true});try{await expectStatus(await handler(request({})),503);assert.equal(mock.calls.length,0);assert.equal(mock.uploads.length,0)}finally{mock.restore()}});
test('Draft and returned files cannot generate closing instructions',async()=>{for(const opts of [{status:'Draft'},{status:'Changes requested'},{status:'Submitted'},{stage:'Accepted Offer'},{dealPatch:{rv_deleted_at:'2026-10-01'}}]){const mock=setup(opts);try{await expectStatus(await handler(request({})),409);assert.equal(mock.calls.length,0)}finally{mock.restore()}}});
test('Preview is recipient-bound, has two PDFs and never sends an email',async()=>{const mock=setup();try{const data=await expectStatus(await handler(request({recipient_email:'injected@example.com'})),200);assert.equal(data.recipient.email,'seller@example.com');assert.equal(data.attachments.length,2);assert.match(data.preview_hash,/^[a-f0-9]{64}$/);assert.ok(data.letter.includes('buyer@example.com'));assert.equal(mock.sends(),0);assert.equal(mock.uploads.length,0)}finally{mock.restore()}});
test('Unrelated supporting files and stale previews are blocked',async()=>{const mock=setup();try{await expectStatus(await handler(request({document_ids:['other-deal-doc']})),400);await expectStatus(await handler(request({action:'send',preview_hash:'stale'})),409);assert.equal(mock.sends(),0);assert.equal(mock.uploads.length,0)}finally{mock.restore()}});
test('Private files require explicit acknowledgement and generated internal documents are rejected',async()=>{const mock=setup();try{await expectStatus(await handler(request({document_ids:['private-doc']})),400);await expectStatus(await handler(request({document_ids:['generated-doc'],confirmed_document_ids:['generated-doc']})),400);const data=await expectStatus(await handler(request({document_ids:['ordinary-doc']})),200);assert.equal(data.additional_files,1);assert.ok(data.attachment_names.includes('Contract.pdf'));assert.equal(mock.sends(),0);assert.equal(mock.uploads.length,0)}finally{mock.restore()}});
test('Trust deposit requires real linked receipt and uses the actual ledger amount',async()=>{let mock=setup({dealPatch:{deposit_holder:'our_brokerage'}});try{await expectStatus(await handler(request({})),409);assert.equal(mock.sends(),0)}finally{mock.restore()}mock=setup({dealPatch:{deposit_holder:'our_brokerage',rv105_receipt_ledger_id:'receipt'}});try{const data=await expectStatus(await handler(request({})),200);assert.equal(data.attachments.length,3);assert.ok(data.attachment_names.includes('Trust_Deposit_Receipt.pdf'));assert.equal(mock.sends(),0)}finally{mock.restore()}});
test('Valid exact-preview send uses immutable reviewed packet, archives, and does not send twice',async()=>{const mock=setup();try{const p=await expectStatus(await handler(request({document_ids:['ordinary-doc']})),200);const body={action:'send',preview_hash:p.preview_hash,document_ids:['ordinary-doc'],recipient_email:'injected@example.com'};const sent=await expectStatus(await handler(request(body)),200);assert.equal(sent.status,'accepted');assert.equal(sent.archive_warning,null);assert.equal(mock.sends(),1);assert.deepEqual(mock.packets[0].to,['seller@example.com']);assert.deepEqual(mock.packets[0].attachments.map(a=>a.filename),p.attachment_names);assert.equal(mock.logs[0].payload_hash,p.preview_hash);assert.equal(mock.rpc.filter(r=>r.name==='rv219_register_closing_pdf').length,2);const repeat=await expectStatus(await handler(request(body)),200);assert.equal(repeat.duplicate,true);assert.equal(repeat.archive_warning,null);assert.equal(mock.sends(),1)}finally{mock.restore()}});
test('Provider failure does not mark accepted or archive generated PDFs',async()=>{const mock=setup({providerFailure:true});try{const p=await expectStatus(await handler(request({})),200);await expectStatus(await handler(request({action:'send',preview_hash:p.preview_hash})),502);assert.equal(mock.sends(),1);assert.equal(mock.logs[0].status,'pending');assert.equal(mock.rpc.filter(r=>r.name==='rv219_register_closing_pdf').length,0);assert.equal(mock.uploads.filter(p=>p.startsWith('transaction-files/')).length,0)}finally{mock.restore()}});

test('Explicitly reviewed private upload requires acknowledgement again on send; no generated internal record can be selected',async()=>{const mock=setup();try{const preview=await expectStatus(await handler(request({document_ids:['private-doc'],confirmed_document_ids:['private-doc']})),200);assert.ok(preview.attachment_names.includes('FINTRAC_identity.pdf'));assert.equal(mock.sends(),0);await expectStatus(await handler(request({action:'send',document_ids:['private-doc'],preview_hash:preview.preview_hash})),400);assert.equal(mock.sends(),0);const sent=await expectStatus(await handler(request({action:'send',document_ids:['private-doc'],confirmed_document_ids:['private-doc'],preview_hash:preview.preview_hash})),200);assert.equal(sent.status,'accepted');assert.equal(mock.sends(),1);assert.deepEqual(mock.packets[0].to,['seller@example.com']);assert.ok(mock.packets[0].attachments.some(a=>a.filename==='FINTRAC_identity.pdf'));await expectStatus(await handler(request({document_ids:['generated-doc'],confirmed_document_ids:['generated-doc']})),400);assert.equal(mock.sends(),1)}finally{mock.restore()}});
