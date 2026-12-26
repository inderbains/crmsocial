import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=stripTypeScriptTypes(read('app/api/rv-mail/inbound/route.ts').replace(/^import .*;\n/gm,'').replace(/^export /gm,''));
const eid='12345678-abcd-4abc-8abc-123456789abc', base='office@realvolt.ca', custom='office@example.com', agent='agent@example.com', other='agent@other.com';
const signing=Buffer.alloc(32,73);
const candidate=(email,domain=email.split('@')[1])=>({email,domain,owner_id:'owner',provider_id:domain,ownership_token:'test'});
function fixture({pending=false,candidates=[],failedDomain='',registryError=false,saveError=false,receivedTo,targets=[],autoStatus=null,deliveryResult="recorded"}={}){
 const saves=[],checks=[],calls=[],seen=new Set(),notices=[],activations=[];
 let fetches=0;
 const env={RV_RESEND_INBOUND_ENABLED:'true',RV_RESEND_WEBHOOK_SECRET:'whsec_'+signing.toString('base64'),RV_RESEND_MANAGEMENT_API_KEY:'re_mock'};
 let to=[];
 const db=()=>({rpc:async(name,args)=>{
  calls.push(name);
  if(name==='rv182n_pending_receive')return {data:pending&&!activations.length};
  if(name==='rv241_pending_incoming_domains')return {data:targets};
  if(name==='rv241_record_delivery_failure'){notices.push(args);return {data:deliveryResult};}
  if(name==='rv182n_custom_receive_candidates')return registryError?{error:{message:'mock'}}:{data:candidates};
  if(name==='rv182n_receive'){saves.push(args);if(saveError)return {error:{message:'mock'}};for(const x of [...args.p_recipients,...args.p_custom])seen.add(args.p_provider+':'+x);return {data:1};}
  throw Error('unexpected RPC');
 }});
 const verifiedDomain=async(d,receiving)=>{assert.equal(receiving,true);checks.push(d.domain);if(d.domain===failedDomain)throw Error('DNS check failed');};
 const fetch=async()=>{fetches++;return Response.json({id:eid,to:receivedTo??to,from:'sender@example.net',subject:'Test',text:'Synthetic message',attachments:[]});};
 const POST=new Function('createHmac','timingSafeEqual','db','verifiedDomain','receivingRecords','approveReceiving','process','fetch','console',source+'\nreturn POST;')(createHmac,timingSafeEqual,db,verifiedDomain,async()=>autoStatus,async(user,brokerage,d)=>{activations.push({user,brokerage,d});return true;},{env},fetch,{warn(){}});
 async function receive(recipients,valid=true,type='email.received',created_at=new Date().toISOString()){
  to=recipients;const raw=JSON.stringify({type,created_at,data:{email_id:eid,to:recipients}}),id='evt_test',ts=String(Math.floor(Date.now()/1000));
  const sign=createHmac('sha256',signing).update(id+'.'+ts+'.'+raw).digest('base64');
  return POST(new Request('https://example.invalid/inbound',{method:'POST',body:raw,headers:{'svix-id':id,'svix-timestamp':ts,'svix-signature':'v1,'+(valid?sign:Buffer.alloc(32).toString('base64'))}}));
 }
 return {receive,saves,checks,calls,seen,notices,activations,get fetches(){return fetches;}};
}
test('managed mail works independently of custom domain setup',async()=>{const f=fixture({pending:true,registryError:true});assert.equal((await f.receive([base])).status,200);assert.deepEqual(f.calls,['rv182n_receive']);assert.deepEqual(f.saves[0].p_recipients,[base]);});
test('mixed recipient mail persists managed copy before pending custom approval; retry idempotent',async()=>{const f=fixture({pending:true});for(let i=0;i<2;i++)assert.equal((await f.receive([custom,base])).status,503);assert.equal(f.seen.size,1);assert.deepEqual(f.calls.slice(0,4),['rv182n_receive','rv182n_pending_receive','rv241_pending_incoming_domains','rv182n_custom_receive_candidates']);for(const d of f.saves){assert.deepEqual(d.p_custom,[]);assert.deepEqual(d.p_recipients,[base]);}});
test('verified office and agent addresses saved together and verified once per exact domain',async()=>{const f=fixture({candidates:[candidate(custom),candidate(agent)]});assert.equal((await f.receive([base,custom,agent])).status,200);assert.deepEqual(f.checks,['example.com']);assert.deepEqual(f.saves.map(s=>[s.p_recipients,s.p_custom]),[[[base],[]],[[],[custom,agent]]]);});
test('unapproved domain cannot suppress approved domain or managed address',async()=>{const f=fixture({pending:true,candidates:[candidate(custom),candidate(other)],failedDomain:'other.com'});assert.equal((await f.receive([base,custom,other])).status,503);assert.deepEqual(f.saves.map(s=>[s.p_recipients,s.p_custom]),[[[base],[]],[[],[custom]]]);});
test('custom-only mail never bypasses receiving approval or verification',async()=>{for(const f of [fixture({pending:true}),fixture({candidates:[candidate(custom)],failedDomain:'example.com'})]){assert.equal((await f.receive([custom])).status,503);assert.equal(f.saves.length,0);}});
test('unmatched recipients and unexpected candidates are not delivered',async()=>{const f=fixture({candidates:[candidate(agent)]});assert.equal((await f.receive([custom])).status,200);assert.equal(f.saves.length,0);const g=fixture({receivedTo:[base]});assert.equal((await g.receive([custom])).status,400);assert.equal(g.saves.length,0);});
test('invalid webhook signature does not retrieve or store email',async()=>{const f=fixture();assert.equal((await f.receive([base],false)).status,401);assert.equal(f.fetches,0);assert.equal(f.saves.length,0);});
test('managed storage failure remains retryable',async()=>{const f=fixture({saveError:true});assert.equal((await f.receive([base])).status,503);});
test('office navigation presents one shared inbox without opening or provisioning a private mailbox',()=>{const mail=read('app/rv-mail.tsx'),office=read('app/brokerage-mail-147.tsx'),settings=read('app/mail-settings-182k1.tsx');assert.doesNotMatch(mail,/My personal mail|Back to brokerage mailbox|setMailboxChoice/);assert.match(mail,/if\(scope!=='personal'\)return;\s*const loaded=await load/);assert.match(mail,/hidden=\{settingsOpen\|\|scope!=='office'\}/);assert.match(mail,/hidden=\{settingsOpen\|\|scope!=='personal'\}/);assert.doesNotMatch(office,/Office address: \{managed.email\}/);assert.match(settings,/hideBrokerageSettings&&<div className="rvms-tabpanel" hidden=\{selected!=='personal'\}/);});


test('a signed first incoming message activates an eligible MX-matched domain and then delivers',async()=>{
 const target={approver:'admin',brokerage_id:'office',domain:'example.com',provider_id:'provider',ownership_token:'token',state:'verified'};
 const autoStatus={prepared:true,approved:false,inboundConfigured:true,dns:{state:'matched'},records:[{type:'MX'}]};
 const f=fixture({pending:true,targets:[target],autoStatus,candidates:[candidate(custom)]});
 assert.equal((await f.receive([custom])).status,200);assert.equal(f.activations.length,1);assert.deepEqual(f.saves[0].p_custom,[custom]);
 const g=fixture({pending:true,targets:[target],autoStatus:{...autoStatus,dns:{state:'conflict'}}});
 assert.equal((await g.receive([custom])).status,503);assert.equal(g.activations.length,0);assert.equal(g.saves.length,0);
});
test('delivery failure events require signature and exact outbound lookup; no incoming fetch',async()=>{
 for(const kind of ['bounced','failed','suppressed']){
  const f=fixture();assert.equal((await f.receive(['Test+extra@example.com'],true,'email.'+kind)).status,200);
  assert.deepEqual(f.notices,[{p_provider:eid,p_recipients:['test+extra@example.com'],p_kind:kind}]);assert.equal(f.fetches,0);
  const g=fixture();assert.equal((await g.receive([custom],false,'email.'+kind)).status,401);assert.equal(g.notices.length,0);
 }
 const f=fixture({deliveryResult:'not_found'});assert.equal((await f.receive([custom],true,'email.bounced')).status,503);
 assert.equal((await f.receive([custom],true,'email.bounced','2020-01-01T00:00:00Z')).status,200);
 const g=fixture();assert.equal((await g.receive([custom],true,'email.delivered')).status,200);assert.equal(g.notices.length,0);
});
test('delivery notice SQL is service-only, matches provider and recipient, and keeps private and office scope separate',()=>{
 const sql=read('supabase/241_mail_delivery_notices.sql');
 assert.match(sql,/REVOKE ALL ON FUNCTION public\.rv241_record_delivery_failure\(uuid,text\[\],text\) FROM public,anon,authenticated/);
 assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.rv241_record_delivery_failure\(uuid,text\[\],text\) TO service_role/);
 assert.match(sql,/provider_id=p_provider::text AND lower\(recipient\)=ANY\(p_recipients\)/);
 assert.match(sql,/i.user_id=private_message.user_id AND i.brokerage_id IS NULL AND i.active/);
 assert.match(sql,/i.brokerage_id=office_message.brokerage_id AND i.user_id IS NULL AND i.active/);
 assert.equal((sql.match(/ON CONFLICT\(identity_id,provider_id\) DO NOTHING/g)||[]).length,2);
 assert.match(sql,/IF n<>1 THEN RETURN 'ambiguous'/);
 assert.doesNotMatch(read('app/rv-mail.tsx'),/notify\(['"](?:Resend accepted|Accepted by Resend)/i);
 assert.doesNotMatch(read('app/brokerage-mail-147.tsx'),/notify\(['"](?:Resend accepted|Accepted by Resend)/i);
});
