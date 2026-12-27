import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createHash,timingSafeEqual} from 'node:crypto';
import vm from 'node:vm';
import {fillTemplate} from '../lib/rv-automation.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const compile=p=>stripTypeScriptTypes(read(p),{mode:'transform'});
const withoutModules=p=>compile(p).replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'');
const config={subject:'Hi {{first_name}}',body:'Your search in {{preferred_area}}',senderName:'Agent',mailingAddress:'Office address'};
const contact={id:'c',user_id:'u',full_name:'Alex Client',contact_type:'Buyer',preferred_area:'Surrey',stage:'New',communication_consent:'Opted in',email:'client@example.test'};
function setup({prior=null,live=true,crmLive=true,unsubscribed=false,reservation={state:'reserved',id:'outbox'},providerStatus='accepted',providerThrows=false}={}){
 let calls=0,reserves=0,updates=[];
 const db=()=>({from:()=>{const chain={select:()=>chain,eq:()=>chain,maybeSingle:async()=>({data:prior,error:null}),update:data=>{updates.push(data);const upd={eq:()=>upd,select:()=>upd,maybeSingle:async()=>({data:{id:'outbox'},error:null})};return upd;}};return chain;},rpc:async()=>{reserves++;return {data:reservation,error:null};}});
 const sandbox={Error,process:{env:{RV_CRM_AUTOMATIC_EMAIL_LIVE:crmLive?'true':'false'}},fillTemplate,db,emailOK:s=>s.includes('@'),managedOutboundLive:()=>live,personalOutbound:async()=>({identity:{email:'agent@realvolt.ca',display_name:'Agent'},key:'re_fake',domain:'realvolt.ca'}),assertNotUnsubscribed:async()=>{if(unsubscribed)throw new Error('Recipient has unsubscribed from marketing');},marketingBody:async(_u,_to,_id,body)=>body+'\nUnsubscribe link',deliverResend:async(msg)=>{calls++;if(providerThrows)throw new Error('timeout');assert.equal(msg.to,contact.email);assert.equal(msg.idempotencyKey,'rv227/auto/job');assert.match(msg.text,/Unsubscribe link/);return {status:providerStatus,providerId:'provider'};},fetch};
 vm.runInNewContext(compile('lib/rv-crm-auto-email.ts').replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'')+'\nthis.send=sendAutomatedEmail;this.render=renderAutoEmail;',sandbox);
 return {send:(c=contact)=>sandbox.send('job',c,config),render:sandbox.render,metrics:()=>({calls,reserves,updates})};
}
test('personalized opted-in email is submitted exactly once and audited',async()=>{
 const x=setup();assert.equal((await x.send()).status,'accepted');assert.equal(x.metrics().calls,1);assert.equal(x.metrics().reserves,1);assert.equal(x.metrics().updates[0].status,'accepted');
});
test('consent, unsubscribe and platform gate block sending',async()=>{
 for(const [opts,c] of [[{}, {...contact,communication_consent:'Unknown'}],[{}, {...contact,communication_consent:'Opted out'}],[{}, {...contact,email:''}],[{unsubscribed:true},contact],[{live:false},contact],[{crmLive:false},contact],[{reservation:{state:'blocked'}},contact]]){
  const x=setup(opts);assert.equal((await x.send(c)).status,'blocked');assert.equal(x.metrics().calls,0);
 }
});
test('existing acceptance or uncertain attempt is never transmitted again',async()=>{
 for(const status of ['accepted','pending','unknown','failed']){
  const x=setup({prior:{id:'outbox',status}});assert.equal((await x.send()).status,status==='pending'?'unknown':status);assert.equal(x.metrics().calls,0);assert.equal(x.metrics().reserves,0);
 }
 const x=setup({reservation:{state:'existing',status:'pending'}});assert.equal((await x.send()).status,'unknown');assert.equal(x.metrics().calls,0);
 const failed=setup({providerStatus:'unknown'});assert.equal((await failed.send()).status,'unknown');assert.equal(failed.metrics().calls,1);
 const timeout=setup({providerThrows:true});assert.equal((await timeout.send()).status,'unknown');assert.equal(timeout.metrics().updates[0].status,'unknown');
});
test('test endpoint takes verified account only; scheduler is authenticated and SQL enforces unique job reservation',()=>{
 const route=read('app/api/rv-automation/test-email/route.ts'),sql=read('supabase/227_crm_automatic_email.sql'),worker=read('lib/rv-crm-automation-worker.ts');
 assert.match(route,/await actor\(req\)/);assert.match(route,/to=u\.email/);assert.match(route,/!\['subject','body'\]\.includes\(key\)/);assert.match(route,/sampleContact/);
 assert.match(sql,/unique index.*rv_auto_job_id/i);assert.match(sql,/communication_consent='Opted in'/);assert.match(sql,/unsubscribed_at is not null/);assert.match(sql,/revoke all.*from public,anon,authenticated/);assert.match(worker,/action_type==='send_email'/);
 assert.doesNotMatch(read('app/api/rv-mail/worker/route.ts'),/runAutomationBatch/);assert.match(read('app/api/rv-automation/run/route.ts'),/sameSecret/);
 for(const filename of ['lib/rv-crm-auto-email.ts','lib/rv-crm-automation-worker.ts','app/api/rv-automation/run/route.ts','app/api/rv-automation/test-email/route.ts'])assert.ok(compile(filename));
});

test('self-test route rejects unauthenticated or caller-selected recipients and personalizes only sample data',async()=>{
 let requests=[],reservations=[];
 const account={id:'owner',email:'owner@example.test'};
 const sandbox={Response,Error,fetch,actor:async req=>{if(req.headers.get('authorization')!=='Bearer session')throw new Error('Unauthenticated');return account;},
  db:()=>({rpc:async(_name,params)=>{reservations.push(params);return {data:'outbox',error:null};},from:()=>{const q={update:()=>q,eq:()=>q,select:()=>q,maybeSingle:async()=>({data:{id:'outbox'},error:null})};return q;}}),
  emailOK:s=>s.includes('@'),provisionManaged:async()=>{},personalOutbound:async()=>({identity:{email:'agent@realvolt.ca',display_name:'Agent'},key:'re_mock',domain:'realvolt.ca'}),
  automaticCrmEmailLive:()=>false,renderAutoEmail:setup().render,sampleContact:{full_name:'Alex Client',preferred_area:'Surrey'},boundedJSON:req=>req.json(),
  deliverResend:async message=>{requests.push(message);return {status:'accepted',providerId:'provider'};}};
 vm.runInNewContext(withoutModules('app/api/rv-automation/test-email/route.ts')+'\nthis.post=POST;this.get=GET;',sandbox);
 const call=(body,auth='Bearer session')=>sandbox.post(new Request('https://example.test/test-email',{method:'POST',headers:{authorization:auth},body:JSON.stringify(body)}));
 assert.equal((await call({},'')).status,401);
 assert.equal((await call({subject:'Test',body:'Test',to:'client@example.test'})).status,400);
 assert.equal((await call({subject:'Test',body:'Test',contactId:'client'})).status,400);
 assert.equal(requests.length,0);assert.equal(reservations.length,0);
 const response=await call({subject:'Hi {{first_name}}',body:'Looking in {{preferred_area}}'});
 assert.equal(response.status,200);assert.equal((await response.json()).status,'accepted');
 assert.equal(requests[0].to,account.email);assert.equal(requests[0].subject,'[TEST] Hi Alex');assert.match(requests[0].text,/Looking in Surrey/);
 assert.equal(reservations[0].p_contact,null);assert.equal(reservations[0].p_user,account.id);
 const status=await sandbox.get(new Request('https://example.test/test-email',{headers:{authorization:'Bearer session'}}));assert.equal((await status.json()).live,false);
});

test('CRM cron invokes the worker only after a valid configured bearer secret',async()=>{
 let runs=0;const secret='test-only-secret-0123456789';
 const sandbox={process:{env:{}},createHash,timingSafeEqual,NextResponse:{json:(body,options)=>Response.json(body,options)},runAutomationBatch:async()=>{runs++;return Response.json({completed:0});}};
 vm.runInNewContext(withoutModules('app/api/rv-automation/run/route.ts')+'\nthis.post=POST;',sandbox);
 const run=auth=>sandbox.post(new Request('https://example.test/run',{method:'POST',headers:{authorization:auth}}));
 assert.equal((await run('Bearer '+secret)).status,503);
 sandbox.process.env.REALVOLT_AUTOMATION_CRON_SECRET=secret;
 assert.equal((await run('Bearer wrong')).status,401);assert.equal(runs,0);
 assert.equal((await run('Bearer '+secret)).status,200);assert.equal(runs,1);
});


// Exercise the actual scheduled worker without touching a database or email provider.
function workerSetup({action='create_task',workflowEnabled=true,contactOwner='owner',stepOwner='owner',contactConsent='Opted in',stage='New',claimed=true,nudges=false,includeNudges=true,emailStatus='accepted',credentials=true}={}){
 const calls=[],writes=[],emails=[];
 const owner='owner',job={id:'job',user_id:owner,run_id:'run',step_id:'step',status:'processing'};
 const run={id:'run',user_id:owner,workflow_id:'workflow',contact_id:'contact',trigger_type:'contact_created',status:'running'};
 const step={id:'step',user_id:stepOwner,workflow_id:'workflow',action_type:action,config:{subject:'Hi {{first_name}}',body:'Buyer in {{preferred_area}}',title:'Follow up with {{first_name}}',priority:'High'},position:1};
 const workflow={id:'workflow',user_id:owner,enabled:workflowEnabled};
 const contact={id:'contact',user_id:contactOwner,full_name:'Alex Client',contact_type:'Buyer',preferred_area:'Surrey',stage,communication_consent:contactConsent,email:'client@example.test'};
 const rows={rv_auto_jobs:job,rv_auto_runs:run,rv_auto_steps:step,rv_auto_workflows:workflow,crm_contacts:contact};
 const db={rpc:async(name,args)=>{calls.push({name,args});if(name==='rv_auto_claim_due_jobs')return {data:claimed?[{job_id:'job'}]:[],error:null};if(name==='rvcrm_schedule_followups')return {data:2,error:null};if(['rv_auto_finish_job','rv_auto_abort_job'].includes(name))return {data:true,error:null};throw Error('Unexpected RPC '+name)},
   from:table=>{let id;const q={select:()=>q,eq:(k,v)=>{assert.equal(k,'id');id=v;return q},single:async()=>{assert.equal(rows[table]?.id,id);return {data:rows[table],error:null}},upsert:async(data,options)=>{writes.push({table,data,options});return {error:null}}};return q}};
 const env={...(credentials?{NEXT_PUBLIC_SUPABASE_URL:'https://test.example.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-only'}:{}),REALVOLT_ENABLE_STALE_LEAD_NUDGES:nudges?'true':'false'};
 const sandbox={process:{env},Date,Error,console,NextResponse:{json:(data,options)=>Response.json(data,options)},fillTemplate,createClient:(url,key)=>{assert.equal(url,'https://test.example.invalid');assert.equal(key,'test-only');return db;},sendAutomatedEmail:async(id,c,config)=>{emails.push({id,c,config});return {status:emailStatus,message:'Test delivery '+emailStatus};}};
 vm.runInNewContext(withoutModules('lib/rv-crm-automation-worker.ts')+'\nthis.run=runAutomationBatch;',sandbox);
 return {run:()=>sandbox.run(10,includeNudges),calls,writes,emails};
}
test('Worker fails closed when private server credentials are missing',async()=>{
 const x=workerSetup({credentials:false});assert.equal((await x.run()).status,503);assert.equal(x.calls.length,0);assert.equal(x.emails.length,0);
});
test('Stale-lead nudges default off and enabled nudges only schedule internal tasks',async()=>{
 for(const [nudges,includeNudges,expected] of [[false,true,false],[true,false,false],[true,true,true]]){
  const x=workerSetup({claimed:false,nudges,includeNudges});const response=await x.run();assert.equal(response.status,200);const result=await response.json();assert.equal(result.staleLeadNudgesEnabled,expected);assert.equal(result.followupsCreated,expected?2:0);assert.equal(x.calls.some(c=>c.name==='rvcrm_schedule_followups'),expected);assert.equal(x.emails.length,0);assert.equal(x.writes.length,0);
 }
});
test('Worker rejects cross-owner contacts and steps before any private write or outbound send',async()=>{
 for(const opts of [{contactOwner:'other-agent'},{stepOwner:'other-agent'}]){
  const x=workerSetup({...opts,action:'send_email'});const result=await (await x.run()).json();assert.equal(result.retryScheduled,1);assert.equal(x.emails.length,0);assert.equal(x.writes.length,0);assert.match(x.calls.find(c=>c.name==='rv_auto_abort_job').args.p_reason,/ownership mismatch/);
 }
});
test('Paused workflow or lost contact cannot send email or create tasks',async()=>{
 for(const opts of [{workflowEnabled:false},{stage:'Lost'},{stage:'Closed'}]){
  const x=workerSetup({...opts,action:'send_email'});const result=await (await x.run()).json();assert.equal(result.stopped,1);assert.equal(x.emails.length,0);assert.equal(x.writes.length,0);assert.equal(x.calls.find(c=>c.name==='rv_auto_abort_job').args.p_permanent,true);
 }
});
test('Worker makes follow-ups idempotent and never emails for task, note or draft actions',async()=>{
 for(const [action,table,onConflict] of [['create_task','crm_tasks','rv_auto_job_id'],['add_note','crm_notes','rv_auto_job_id'],['draft_email','rv_auto_email_drafts','job_id']]){
  const x=workerSetup({action});const result=await (await x.run()).json();assert.equal(result.completed,1);assert.equal(x.writes.length,1);assert.equal(x.writes[0].table,table);assert.equal(x.writes[0].data.user_id,'owner');assert.equal(x.writes[0].options.onConflict,onConflict);assert.equal(x.writes[0].options.ignoreDuplicates,true);assert.equal(x.emails.length,0);
 }
 const optedOut=workerSetup({action:'draft_email',contactConsent:'Opted out'});assert.equal((await (await optedOut.run()).json()).completed,1);assert.equal(optedOut.writes.length,0);assert.equal(optedOut.emails.length,0);
});
test('Automatic email step stops when consent-gated sender blocks or cannot confirm delivery',async()=>{
 for(const emailStatus of ['blocked','unknown','accepted']){
  const x=workerSetup({action:'send_email',emailStatus});const result=await (await x.run()).json();assert.equal(x.emails.length,1);assert.equal(result.completed,emailStatus==='accepted'?1:0);assert.equal(result.stopped,emailStatus==='accepted'?0:1);assert.equal(x.writes.length,0);if(emailStatus!=='accepted')assert.equal(x.calls.find(c=>c.name==='rv_auto_abort_job').args.p_permanent,true);
 }
});
