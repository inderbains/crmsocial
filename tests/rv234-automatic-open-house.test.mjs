import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import {defaultSteps,validateCampaignSteps,renderCampaignText,nextCampaignStep,stepTitles} from '../lib/rv-open-house-campaign-config.mjs';
import {buyerGuideSections,createBuyerGuidePdf,validateBuyerGuide,validateGuideBranding,defaultGuideBranding} from '../lib/rv-buyer-guide.mjs';
import {PDFDocument} from 'pdf-lib';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function setup({step=1,opted=false,consentValid=true,unsubscribed=false,address='123 Business Rd, Surrey BC',withMedia=false,rateLimited=false,source='QR poster - MLS email requested v234'}={}){
 const now=new Date().toISOString(),sent=[],updates=[];
 const owner='11111111-1111-4111-8111-111111111111',eventId='22222222-2222-4222-8222-222222222222';
 const job={automatic_requested_sheet:true,checkin_id:'visit',event_id:eventId,user_id:owner,recipient:'visitor@example.test',sender:'host@realvolt.ca',contact_id:'contact',steps:defaultSteps,guide:buyerGuideSections,mailing_address:address,next_step:step,created_at:now,due_at:now,history:[],status:'queued'};
 const v={event_id:eventId,visitor_name:'Alex Visitor',visitor_email:job.recipient,marketing_consent:opted,contact_id:'contact',owner_user_id:owner,source};
 const event={id:eventId,user_id:owner,status:'published',auto_thank_you:false,address:'123 Test Ave',city:'Surrey',agent_name:'Agent',brokerage_name:'Test Realty',agent_email:'agent@example.test',sheet_path:owner+'/'+eventId+'/33333333-3333-4333-8333-333333333333.pdf'};
 const store={from:table=>{let upd=null;const q={select:()=>q,eq:()=>q,lt:()=>q,lte:()=>q,order:()=>q,limit:async()=>({data:[job]}),update:u=>{upd=u;updates.push(u);return q;},then:resolve=>resolve({error:null}),maybeSingle:async()=>({data:table==='open_house_checkins'?v:table==='open_house_events'?event:table==='crm_contacts'?{email:job.recipient}:table==='rv_oh_campaign_settings'?(()=>{throw Error('settings must not be queried')})():upd?{checkin_id:'visit'}:{status:'processing'}})};return q;},rpc:async()=>{throw Error('Automatic sequence does not require manual settings')},storage:{from:()=>({download:async()=>({data:new Blob(['%PDF-1.4 example'])})})}};
 const code=stripTypeScriptTypes(read('lib/rv-open-house-campaign.ts'),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'')+'\nthis.run=processOpenHouseCampaigns;';
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3LsAAAAASUVORK5CYII=','base64');
 const media=withMedia?{headshot:png,headshotMime:'image/png',agentLogo:png,agentLogoMime:'image/png'}:{};
 const sandbox={Buffer,Date,Error,process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.test'}},validateCampaignSteps,validateBuyerGuide,validateGuideBranding,loadGuideAgentMedia:async()=>media,createBuyerGuidePdf,renderCampaignText,nextCampaignStep,stepTitles,documentPublicUrl:()=> 'https://example.test/public/MLS.pdf',OPEN_HOUSE_BUCKET:'realvolt-openhouse-public',loadOpenHouseBrand:async()=>withMedia?{name:'Test Realty',logo:png.toString('base64'),mime:'image/png'}:null,renderOpenHouseThanks:()=>({inlineLogo:withMedia?{filename:'brokerage.png',content:png.toString('base64'),content_id:'rv-open-house-logo'}:undefined}),assertNotUnsubscribed:async()=>{if(unsubscribed)throw Error('Recipient has unsubscribed from marketing')},unsubscribeLink:async()=> 'https://example.test/unsubscribe?t=abc',marketingBody:async(_o,_r,_c,b)=>{if(!consentValid||unsubscribed)throw Error('Marketing requires recorded contact opt-in');return b+'\n\nAgent\n'+address+'\nUnsubscribe from marketing emails: https://example.test/unsubscribe?t=abc';},sendMail:async(...args)=>{if(rateLimited){const err=new Error('Rate limited before provider');err.name='RealVoltMailRateLimit';throw err;}sent.push(args);return {status:'accepted',id:'mail'};}};
 vm.runInNewContext(code,sandbox);
 return {sent,updates,run:()=>sandbox.run(store)};
}
test('required MLS request receives only welcome even without marketing agreement or mailing address',async()=>{
 const w=setup({address:''});await w.run();assert.equal(w.sent.length,1);assert.equal(w.sent[0][5][0].filename,'MLS-Property-Sheet.pdf');assert.match(w.sent[0][3],/property information you requested/);assert.match(w.sent[0][8],/unsubscribe/);assert.equal(w.updates.at(-1).status,'completed');
});
test('positive opt-in enrolls without settings, attaches guide at day three with all saved branding',async()=>{
 const first=setup({opted:true,withMedia:true});await first.run();assert.equal(first.sent.length,1);assert.equal(first.updates.at(-1).next_step,2);assert.equal(first.sent[0][9].length,3);assert.match(first.sent[0][8],/cid:rv-open-house-headshot/);
 const guide=setup({opted:true,step:3,withMedia:true});await guide.run();assert.equal(guide.sent.length,1);assert.equal((await PDFDocument.load(Buffer.from(guide.sent[0][5][0].content,'base64'))).getPageCount(),8);
});
test('marketing never sends without explicit opt-in, valid mailing address, matching request and current consent',async()=>{
 for(const opts of [{opted:false},{opted:true,address:''},{opted:true,unsubscribed:true},{opted:true,consentValid:false},{opted:true,source:'QR poster'}]){
  const w=setup({step:2,...opts});await w.run();assert.equal(w.sent.length,0,JSON.stringify(opts));
 }
 const w=setup({unsubscribed:true});await w.run();assert.equal(w.sent.length,0);
});
test('mandatory MLS request and optional follow-up with no activation or confirmation button',()=>{
 const page=read('app/open-house/page.tsx'),manager=read('app/open-house-manager.tsx'),ui=read('app/rv-open-house-campaign.tsx'),sql=read('supabase/234_automatic_open_house_followup.sql');
 assert.match(page,/required checked=\{requestSheet\}/);assert.match(page,/checked=\{marketing\}/);assert.match(page,/Optional; unsubscribe anytime/);
 assert.doesNotMatch(manager,/>Email campaign<|Send a thank-you email to opted-in visitors/);
 assert.doesNotMatch(ui,/confirm\(|Enable five-email follow-up/);
 assert.match(sql,/new.source<>'QR poster - MLS email requested v234'/);
 assert.match(sql,/new.marketing_consent and length\(btrim\(addr\)\)/);
 assert.match(sql,/on conflict\(checkin_id\) do nothing/);
 assert.deepEqual(defaultGuideBranding,{headshot:true,agentLogo:true,brokerageLogo:true});
});

test('known pre-send quota limit defers rather than drops the welcome',async()=>{const w=setup({rateLimited:true});await w.run();assert.equal(w.sent.length,0);assert.equal(w.updates.at(-1).status,'queued');assert.match(w.updates.at(-1).stop_reason,/capacity/);});
