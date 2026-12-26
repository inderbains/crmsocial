import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {PDFDocument} from 'pdf-lib';
import {buyerGuideSections,createBuyerGuidePdf,validateBuyerGuide,validateGuideBranding} from '../lib/rv-buyer-guide.mjs';
import {defaultSteps,validateCampaignSteps,renderCampaignText,nextCampaignStep,stepTitles} from '../lib/rv-open-house-campaign-config.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('five-step schedule starts now, asks about property, sends guide then similar properties and final follow-up',()=>{
 assert.deepEqual(validateCampaignSteps(defaultSteps).map(s=>s.day),[0,1,3,7,14]);
 assert.match(defaultSteps[1].body,/interested in this home/);
 assert.match(stepTitles[2],/guide/);
 assert.match(defaultSteps[3].body,/similar homes/);
 assert.match(defaultSteps[4].body,/one last time/);
 const start='2026-12-25T19:00:00Z',now=Date.parse(start);
 assert.equal(nextCampaignStep(defaultSteps,1,start,now).next_step,2);
 assert.equal(nextCampaignStep(defaultSteps,4,start,now).due_at,'2027-01-08T19:00:00.000Z');
 assert.equal(nextCampaignStep(defaultSteps,5,start,now),null);
 const custom=structuredClone(defaultSteps);custom[1].enabled=false;
 assert.equal(nextCampaignStep(custom,1,start,now).next_step,3);
 assert.equal(nextCampaignStep(defaultSteps,1,start,now+5*86400000).due_at,'2026-12-31T19:00:00.000Z');
 for(const bad of [{...defaultSteps[0],day:1},{...defaultSteps[0],enabled:false},{...defaultSteps[0],subject:'x\r\nBcc: foo'}])assert.throws(()=>validateCampaignSteps([bad,...defaultSteps.slice(1)]));
 assert.match(renderCampaignText(defaultSteps[1],{address:'11883 River Road'},{visitor_name:'Alex Client'}).text,/Hi Alex,[\s\S]*11883 River Road/);
});
test('editable guide renders the same eight-page PDF for sample and actual delivery',async()=>{
 const edited=structuredClone(buyerGuideSections);edited[0].title='Your buying plan';
 const pdf=await createBuyerGuidePdf({brokerage:'Orange Realty',agentName:'Rabaab Bains',sections:edited});
 assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
 const parsed=await PDFDocument.load(pdf);assert.equal(parsed.getPageCount(),8);assert.equal(parsed.getAuthor(),'Orange Realty');
 assert.throws(()=>validateBuyerGuide([{title:'Invalid'}]));
 edited[0].items[0][1]='x'.repeat(381);assert.throws(()=>validateBuyerGuide(edited));
});
function setup({step=1,consent=true,reply=false,disabled=false,contactOK=true,claim=true,fail=false,wrongOwner=false,expired=false,oversize=false}={}){
 const now=new Date().toISOString(),sent=[],updates=[];
 const job={checkin_id:'visit',event_id:'event',user_id:'owner',recipient:'visitor@example.test',sender:'host@realvolt.ca',contact_id:'contact',steps:defaultSteps,guide:buyerGuideSections,mailing_address:'123 Main St, Surrey BC',next_step:step,created_at:now,due_at:expired?'2020-01-01T00:00:00Z':now,history:[],status:'queued'};
 const v={event_id:'event',visitor_name:'Alex Client',visitor_email:job.recipient,marketing_consent:consent,contact_id:'contact',owner_user_id:'owner'};
 const event={id:'22222222-2222-4222-8222-222222222222',user_id:'11111111-1111-4111-8111-111111111111',status:'closed',auto_thank_you:true,address:'11883 River Road',city:'Surrey',agent_name:'Agent',brokerage_name:'Orange Realty',agent_email:'agent@example.test',agent_phone:'',sheet_path:'11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/33333333-3333-4333-8333-333333333333.pdf'};
 const store={from:table=>{let upd=null;const q={select:()=>q,eq:()=>q,lt:()=>q,lte:()=>q,order:()=>q,limit:async()=>({data:[job]}),update:u=>{upd=u;updates.push(u);return q;},then:resolve=>resolve({error:null}),maybeSingle:async()=>({data:table==='open_house_checkins'?(wrongOwner?null:v):table==='open_house_events'?{...event,id:job.event_id,user_id:job.user_id,sheet_path:event.sheet_path}:table==='rv_oh_campaign_settings'?{enabled:!disabled,enabled_since:now}:upd?(claim?{checkin_id:'visit'}:null):{status:'processing'}})};return q;},rpc:async()=>({data:reply}),storage:{from:()=>({download:async()=>({data:new Blob(['%PDF-1.4',oversize?'a'.repeat(6100000):'abc'])})})}};
 // The realistic path/event identifiers are used in the simulated query.
 job.event_id=event.id;job.user_id=event.user_id;v.event_id=event.id;v.owner_user_id=event.user_id;
 const source=stripTypeScriptTypes(read('lib/rv-open-house-campaign.ts'),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'')+'\nthis.run=processOpenHouseCampaigns;';
 const sandbox={Buffer,Date,Error,process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.test'}},validateCampaignSteps,validateBuyerGuide,validateGuideBranding,loadGuideAgentMedia:async()=>({}),createBuyerGuidePdf,renderCampaignText,nextCampaignStep,stepTitles,documentPublicUrl:()=> 'https://example.test/public/MLS.pdf',OPEN_HOUSE_BUCKET:'realvolt-openhouse-public',loadOpenHouseBrand:async()=>null,renderOpenHouseThanks:()=>({}),marketingBody:async(_o,_r,_c,b)=>{if(!contactOK)throw Error('Marketing requires recorded contact opt-in');return b+'\n\nAgent\n123 Main St\nUnsubscribe from marketing emails: https://example.test/unsubscribe?t=abc';},sendMail:async(...args)=>{sent.push(args);if(fail)throw Error('provider timeout');return {status:'accepted',id:'mail'};}};
 vm.runInNewContext(source,sandbox);
 return {sent,updates,run:()=>sandbox.run(store)};
}
test('first email attaches MLS PDF; oversized public sheet uses link, not a false attachment claim',async()=>{
 const w=setup();await w.run();assert.equal(w.sent.length,1);assert.equal(w.sent[0][5][0].filename,'MLS-Property-Sheet.pdf');assert.match(w.sent[0][8],/https:\/\/example.test\/unsubscribe/);assert.equal(w.updates.at(-1).next_step,2);
 const large=setup({oversize:true});await large.run();assert.equal(large.sent[0][5].length,0);assert.match(large.sent[0][3],/https:\/\/example.test\/public/);
});
test('third email contains generated buyer guide, other follow-ups do not attach it; last stops',async()=>{
 for(const step of [2,3,4,5]){
  const w=setup({step});await w.run();assert.equal(w.sent.length,1);assert.equal(w.sent[0][5].length,step===3?1:0);
  if(step===3){const b=Buffer.from(w.sent[0][5][0].content,'base64');assert.equal((await PDFDocument.load(b)).getPageCount(),8);}
  assert.equal(w.updates.at(-1).status,step===5?'completed':'queued');
 }
});
test('consent changes, reply, disable, bad ownership, expiry and failed claims never send',async()=>{
 for(const options of [{consent:false},{reply:true},{disabled:true},{contactOK:false},{claim:false},{wrongOwner:true},{expired:true}]){
  const w=setup(options);await w.run();assert.equal(w.sent.length,0,JSON.stringify(options));
 }
});
test('ambiguous provider outcome stops sequence rather than retrying',async()=>{
 const w=setup({fail:true});await w.run();assert.equal(w.sent.length,1);assert.equal(w.updates.at(-1).status,'unknown');assert.equal(w.updates.at(-1).next_step,undefined);
});
test('migration enrolls only new opt-in legacy automatic thank-you events and isolates private tables',()=>{
 const sql=read('supabase/232_open_house_campaign.sql');
 assert.match(sql,/enabled_since<=v.created_at/);assert.match(sql,/marketing_consent and contact_id=new.contact_id/);
 assert.match(sql,/on conflict\(checkin_id\) do nothing/);assert.match(sql,/before insert on public.rv_mail_schedule/);
 assert.match(sql,/return null;/);assert.match(sql,/enable row level security/);
 assert.match(sql,/revoke all on public.rv_oh_campaign_settings,public.rv_oh_campaigns from public,anon,authenticated/);
});
