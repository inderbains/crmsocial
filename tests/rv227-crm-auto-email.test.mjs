import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {fillTemplate} from '../lib/rv-automation.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const compile=p=>stripTypeScriptTypes(read(p),{mode:'transform'});
const config={subject:'Hi {{first_name}}',body:'Your search in {{preferred_area}}',senderName:'Agent',mailingAddress:'Office address'};
const contact={id:'c',user_id:'u',full_name:'Alex Client',contact_type:'Buyer',preferred_area:'Surrey',stage:'New',communication_consent:'Opted in',email:'client@example.test'};
function setup({prior=null,live=true,unsubscribed=false,reservation={state:'reserved',id:'outbox'},providerStatus='accepted'}={}){
 let calls=0,reserves=0,updates=[];
 const db=()=>({from:()=>{const chain={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({data:prior,error:null}),update:data=>{updates.push(data);const upd={eq:()=>upd,select:()=>upd,maybeSingle:async()=>({data:{id:'outbox'},error:null})};return upd;}};return chain;},rpc:async()=>{reserves++;return {data:reservation,error:null};}});
 const sandbox={Error,fillTemplate,db,emailOK:s=>s.includes('@'),managedOutboundLive:()=>live,personalOutbound:async()=>({identity:{email:'agent@realvolt.ca',display_name:'Agent'},key:'re_fake',domain:'realvolt.ca'}),assertNotUnsubscribed:async()=>{if(unsubscribed)throw new Error('Recipient has unsubscribed from marketing');},marketingBody:async(_u,_to,_id,body)=>body+'\nUnsubscribe link',deliverResend:async(msg)=>{calls++;assert.equal(msg.to,contact.email);assert.equal(msg.idempotencyKey,'rv227/auto/job');assert.match(msg.text,/Unsubscribe link/);return {status:providerStatus,providerId:'provider'};},fetch};
 vm.runInNewContext(compile('lib/rv-crm-auto-email.ts').replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'')+'\nthis.send=sendAutomatedEmail;this.render=renderAutoEmail;',sandbox);
 return {send:(c=contact)=>sandbox.send('job',c,config),render:sandbox.render,metrics:()=>({calls,reserves,updates})};
}
test('personalized opted-in email is submitted exactly once and audited',async()=>{
 const x=setup();assert.equal((await x.send()).status,'accepted');assert.equal(x.metrics().calls,1);assert.equal(x.metrics().reserves,1);assert.equal(x.metrics().updates[0].status,'accepted');
});
test('consent, unsubscribe and platform gate block sending',async()=>{
 for(const [opts,c] of [[{}, {...contact,communication_consent:'Unknown'}],[{}, {...contact,communication_consent:'Opted out'}],[{}, {...contact,email:''}],[{unsubscribed:true},contact],[{live:false},contact],[{reservation:{state:'blocked'}},contact]]){
  const x=setup(opts);assert.equal((await x.send(c)).status,'blocked');assert.equal(x.metrics().calls,0);
 }
});
test('existing acceptance or uncertain attempt is never transmitted again',async()=>{
 for(const status of ['accepted','pending','unknown','failed']){
  const x=setup({prior:{id:'outbox',status}});assert.equal((await x.send()).status,status==='pending'?'unknown':status);assert.equal(x.metrics().calls,0);assert.equal(x.metrics().reserves,0);
 }
 const x=setup({reservation:{state:'existing',status:'pending'}});assert.equal((await x.send()).status,'unknown');assert.equal(x.metrics().calls,0);
 const failed=setup({providerStatus:'unknown'});assert.equal((await failed.send()).status,'unknown');assert.equal(failed.metrics().calls,1);
});
test('test endpoint takes verified account only; scheduler is authenticated and SQL enforces unique job reservation',()=>{
 const route=read('app/api/rv-automation/test-email/route.ts'),sql=read('supabase/227_crm_automatic_email.sql'),worker=read('lib/rv-crm-automation-worker.ts');
 assert.match(route,/await actor\(req\)/);assert.match(route,/to=u\.email/);assert.match(route,/!\['subject','body'\]\.includes\(key\)/);assert.match(route,/sampleContact/);
 assert.match(sql,/unique index.*rv_auto_job_id/i);assert.match(sql,/communication_consent='Opted in'/);assert.match(sql,/unsubscribed_at is not null/);assert.match(sql,/revoke all.*from public,anon,authenticated/);assert.match(worker,/action_type==='send_email'/);
 assert.match(read('app/api/rv-mail/worker/route.ts'),/runAutomationBatch\(1,false\)/);assert.match(read('app/api/rv-automation/run/route.ts'),/sameSecret/);
 for(const filename of ['lib/rv-crm-auto-email.ts','lib/rv-crm-automation-worker.ts','app/api/rv-automation/run/route.ts','app/api/rv-automation/test-email/route.ts'])assert.ok(compile(filename));
});
