import {db,sendMail} from './rv-mail-server';
import {marketingBody,assertNotUnsubscribed,unsubscribeLink} from './rv-mail-consent';
import type {ResendAttachment} from './rv-resend-server';
import {loadOpenHouseBrand,renderOpenHouseThanks} from './rv-open-house-thanks';
import {loadGuideAgentMedia} from './rv-buyer-guide-media';
import {createBuyerGuidePdf,validateBuyerGuide,validateGuideBranding} from './rv-buyer-guide.mjs';
import {validateCampaignSteps,renderCampaignText,nextCampaignStep,stepTitles} from './rv-open-house-campaign-config.mjs';
import {documentPublicUrl,OPEN_HOUSE_BUCKET,type OpenHouseEvent} from './open-house';
type Store=ReturnType<typeof db>;
type Campaign={checkin_id:string;event_id:string;user_id:string;contact_id:string;recipient:string;sender:string;steps:unknown;guide:unknown;guide_branding?:unknown;automatic_requested_sheet?:boolean;mailing_address:string;next_step:number;created_at:string;due_at:string;history:unknown[];status:string};
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const line=(s:unknown)=>String(s??'').replace(/[\r\n\u0000-\u001f]/g,' ').trim().slice(0,250);
const same=(a:unknown,b:unknown)=>String(a??'').trim().toLowerCase()===String(b??'').trim().toLowerCase();
const MAX_SHEET=6_000_000;
class Stop extends Error{}
const allBranding={headshot:true,agentLogo:true,brokerageLogo:true};
async function checkActive(s:Store,job:Campaign){
 if(job.automatic_requested_sheet){
  const state=await s.from('rv_oh_campaigns').select('status').eq('checkin_id',job.checkin_id).eq('user_id',job.user_id).maybeSingle();
  if(state.error)throw new Error('Campaign safeguards unavailable');
  if(state.data?.status!=='processing')throw new Stop('Campaign stopped');
  return;
 }
 const [settings,state,reply]=await Promise.all([
  s.from('rv_oh_campaign_settings').select('enabled,enabled_since').eq('event_id',job.event_id).eq('user_id',job.user_id).maybeSingle(),
  s.from('rv_oh_campaigns').select('status').eq('checkin_id',job.checkin_id).eq('user_id',job.user_id).maybeSingle(),
  s.rpc('rv_oh_has_reply',{p_user:job.user_id,p_recipient:job.recipient,p_since:job.created_at})
 ]);
 if(settings.error||state.error||reply.error)throw new Error('Campaign safeguards unavailable');
 if(!settings.data?.enabled||new Date(settings.data.enabled_since)>new Date(job.created_at)||state.data?.status!=='processing')throw new Stop('Campaign disabled or stopped');
 if(reply.data===true)throw new Stop('Visitor replied in RealVolt');
}
export async function buyerGuideForEvent(s:Store,event:OpenHouseEvent,sections:unknown,sample=false,brandingOptions?:unknown){
 const options=validateGuideBranding(brandingOptions);
 const brand=await loadOpenHouseBrand(s,event.user_id,event.brokerage_name);
 const render=renderOpenHouseThanks({brokerageName:event.brokerage_name,agentName:event.agent_name},brand);
 const media=await loadGuideAgentMedia(s,event.user_id,options);
 return createBuyerGuidePdf({brokerage:brand?.name||event.brokerage_name,agentName:event.agent_name,agentEmail:event.agent_email,agentPhone:event.agent_phone,
  branding:options,...media,logo:options.brokerageLogo&&render.inlineLogo?Buffer.from(render.inlineLogo.content,'base64'):undefined,logoMime:brand?.mime,sections:validateBuyerGuide(sections),sample});
}
async function propertySheet(s:Store,event:OpenHouseEvent){
 const path=event.sheet_path;
 // Strictly the event's own public marketing upload, never private deal documents or an arbitrary URL.
 if(!path||!path.startsWith(event.user_id+'/'+event.id+'/')||!/^[-a-f0-9]+\/[-a-f0-9]+\/[-a-f0-9]+\.pdf$/i.test(path))throw new Stop('Public MLS sheet unavailable');
 const result=await s.storage.from(OPEN_HOUSE_BUCKET).download(path);
 if(result.error||!result.data)throw new Stop('Public MLS sheet unavailable');
 const b=Buffer.from(await result.data.arrayBuffer());
 if(b.subarray(0,5).toString()!=='%PDF-')throw new Stop('Public MLS sheet is not a PDF');
 if(b.length>MAX_SHEET)return {files:[],note:'View the property information (MLS sheet): '+documentPublicUrl(process.env.NEXT_PUBLIC_SUPABASE_URL||'',path)};
 return {files:[{filename:'MLS-Property-Sheet.pdf',content:b.toString('base64')}],note:'The property information (MLS sheet) is attached for your reference.'};
}
async function sendStep(s:Store,job:Campaign){
 const [v,e]=await Promise.all([
  s.from('open_house_checkins').select('event_id,owner_user_id,visitor_name,visitor_email,marketing_consent,contact_id,source').eq('id',job.checkin_id).eq('owner_user_id',job.user_id).maybeSingle(),
  s.from('open_house_events').select('*').eq('id',job.event_id).eq('user_id',job.user_id).maybeSingle()
 ]);
 if(v.error||e.error)throw new Error('Campaign records unavailable');
 const requested=job.automatic_requested_sheet===true&&v.data?.source==='QR poster - MLS email requested v234';
 const welcome=requested&&job.next_step===1;
 if(!v.data||!e.data||v.data.event_id!==job.event_id||(!welcome&&!v.data.marketing_consent)||v.data.contact_id!==job.contact_id||!same(v.data.visitor_email,job.recipient)||(!requested&&!e.data.auto_thank_you)||e.data.status==='draft'||(job.automatic_requested_sheet&&!requested))throw new Stop('Visitor consent or event changed');
 if(Date.now()-new Date(job.due_at).getTime()>24*3600000)throw new Stop('Scheduled send expired');
 await checkActive(s,job);
 const event=e.data as OpenHouseEvent,steps=validateCampaignSteps(job.steps),step=steps[job.next_step-1];
 if(!step?.enabled)throw new Stop('Campaign step disabled');
 const branding=await loadOpenHouseBrand(s,job.user_id,event.brokerage_name);
 const logo=renderOpenHouseThanks({agentName:event.agent_name,brokerageName:event.brokerage_name},branding).inlineLogo;
 const inline:ResendAttachment[]=logo?[logo]:[];
 const rawMedia=await (requested?loadGuideAgentMedia(s,job.user_id,allBranding):Promise.resolve({}));
 const media=rawMedia as {agentLogo?:Buffer;agentLogoMime?:string;headshot?:Buffer;headshotMime?:string};
 // Keep inline email imagery small; the higher-resolution guide may still embed it.
 if((media.agentLogo?.length||0)>500_000)media.agentLogo=undefined;
 if((media.headshot?.length||0)>500_000)media.headshot=undefined;
 if(media.agentLogo)inline.push({filename:'agent-logo.png',content:media.agentLogo.toString('base64'),content_id:'rv-open-house-agent-logo'});
 if(media.headshot)inline.push({filename:media.headshotMime==='image/png'?'agent-headshot.png':'agent-headshot.jpg',content:media.headshot.toString('base64'),content_id:'rv-open-house-headshot'});
 const content=renderCampaignText(welcome?{...step,subject:'Your requested MLS sheet for {{property}}',body:'Thank you for checking in at {{property}}. Here is the property information you requested.'}:step,event,v.data);
 let files:{filename:string;content:string}[]=[],note='';
 if(job.next_step===1){const sheet=await propertySheet(s,event);files=sheet.files;note=sheet.note;}
 if(job.next_step===3){files=[{filename:'Home-Buyers-Guide.pdf',content:(await buyerGuideForEvent(s,event,job.guide,false,requested?allBranding:job.guide_branding)).toString('base64')}];note="I've attached your home buyer's guide.";}
 const agent=line(event.agent_name)||'Your open house host',brokerage=line(branding?.name||event.brokerage_name);
 const body=[content.text,note,'Warm regards,',[agent,brokerage,line(event.agent_phone),line(event.agent_email)].filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
 const footerIdentity=[agent,brokerage].filter(Boolean).join(' · ').slice(0,200);
 // Re-check verified contact opt-in and unsubscribe immediately before send, and check replies again.
 await checkActive(s,job);
 let text:string;
 const address=[event.followup_mailing_address,branding?.address,job.mailing_address].map(x=>String(x||'').trim()).find(x=>x.length>=10&&x.length<=500)||'';
 try{
  if(welcome){
   const contact=await s.from('crm_contacts').select('email').eq('id',job.contact_id).eq('user_id',job.user_id).maybeSingle();
   if(contact.error||!same(contact.data?.email,job.recipient))throw new Stop('Visitor contact changed');
   await assertNotUnsubscribed(job.user_id,job.recipient);
   text=body+'\n\n'+footerIdentity+(address?'\n'+address:'')+'\nUnsubscribe from marketing emails: '+await unsubscribeLink(job.user_id,job.recipient);
  }else{
   if(!address)throw new Stop('Business mailing address required for marketing follow-up');
   text=await marketingBody(job.user_id,job.recipient,job.contact_id,body,footerIdentity,address);
  }
 }
 catch(err){if(/opt-in|unsubscribed/i.test((err as Error).message))throw new Stop('Contact opted out');throw err;}
 const unsub=text.slice(text.lastIndexOf('Unsubscribe from marketing emails: ')+'Unsubscribe from marketing emails: '.length).trim();
 const footer=text.slice(body.length).trim().split('\n').filter(p=>!p.startsWith('Unsubscribe'));
 const property=esc([event.address,event.city].filter(Boolean).join(', '));
 const agentImages=(media.headshot?'<img src="cid:rv-open-house-headshot" width="68" style="display:inline-block;width:68px;height:auto;border-radius:8px;margin-right:12px" alt="Agent photo">':'')+(media.agentLogo?'<img src="cid:rv-open-house-agent-logo" width="106" style="display:inline-block;width:106px;height:auto" alt="Agent logo">':'');

 const html='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f2;font-family:Arial,sans-serif;color:#213a31"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:white;border:1px solid #dfe6df;border-radius:12px"><tr><td style="height:5px;background:#214c3b"></td></tr><tr><td style="padding:24px 30px"><table role="presentation" width="100%"><tr><td style="font-weight:bold;color:#214c3b">'+esc(brokerage||agent)+'</td>'+(logo?'<td align="right"><img src="cid:rv-open-house-logo" width="120" style="max-width:120px;height:auto" alt="'+esc(brokerage)+' logo"></td>':'')+'</tr></table></td></tr><tr><td style="padding:0 30px 30px"><h1 style="font:30px Georgia,serif;color:#173c2d">'+esc(job.next_step===1?'Thank you for coming by.':stepTitles[job.next_step-1])+'</h1><div style="padding:14px;background:#eff4ef;border-radius:8px;color:#173c2d"><small>PROPERTY VISITED</small><br><strong>'+property+'</strong></div><p style="font-size:16px;line-height:1.65;white-space:pre-wrap">'+esc(body)+'</p>'+(agentImages?'<div style="padding-top:8px">'+agentImages+'</div>':'')+'</td></tr><tr><td style="background:#f6f8f5;padding:16px 30px;font-size:12px;line-height:1.6">'+footer.map(esc).join('<br>')+'<br><a href="'+esc(unsub)+'" style="color:#214c3b">Unsubscribe from marketing emails</a></td></tr></table></td></tr></table>';
 if(!unsub.startsWith('https://'))throw new Error('Unsubscribe link unavailable');
 const sent=await sendMail(job.user_id,job.recipient,content.subject,text,job.contact_id,files,false,job.sender,html,requested?(inline.length?inline:undefined):logo);
 return {sent,steps,continueFollowup:!requested||!!v.data.marketing_consent};
}
export async function processOpenHouseCampaigns(s:Store=db()){
 // Recovery is deliberately non-retrying: an interrupted provider call may have been accepted.
 const recovered=await s.from('rv_oh_campaigns').update({status:'unknown',stop_reason:'Delivery outcome uncertain; review before contacting visitor'}).eq('status','processing').lt('claimed_at',new Date(Date.now()-30*60000).toISOString());
 if(recovered.error)throw new Error('Campaign recovery unavailable');
 const due=await s.from('rv_oh_campaigns').select('*').eq('status','queued').lte('due_at',new Date().toISOString()).order('due_at').limit(2);
 if(due.error)throw new Error('Campaign queue unavailable');
 let processed=0;
 for(const job of due.data as Campaign[]){
  const claim=await s.from('rv_oh_campaigns').update({status:'processing',claimed_at:new Date().toISOString()}).eq('checkin_id',job.checkin_id).eq('status','queued').eq('next_step',job.next_step).select('checkin_id').maybeSingle();
  if(claim.error||!claim.data)continue;
  let update:Record<string,unknown>;
  try{
   const {sent,steps,continueFollowup}=await sendStep(s,job);
   const history=[...job.history,{step:job.next_step,status:sent.status,at:new Date().toISOString(),mail_id:sent.id}];
   const next=sent.status==='accepted'&&continueFollowup?nextCampaignStep(steps,job.next_step,job.created_at):null;
   update={history,...(next?{...next,status:'queued',claimed_at:null,stop_reason:null}:{status:sent.status==='accepted'?'completed':sent.status==='failed'?'failed':'unknown',stop_reason:sent.status==='accepted'?null:'Delivery not confirmed; stopped'})};
  }catch(err){
   // The reservation failed before calling the provider; only this known pre-send limit may be retried.
   if(err instanceof Error&&err.name==='RealVoltMailRateLimit')update={status:'queued',claimed_at:null,due_at:new Date(Date.now()+15*60000).toISOString(),stop_reason:'Waiting for mailbox sending capacity'};
   else update={status:err instanceof Stop?'cancelled':'unknown',stop_reason:err instanceof Stop?err.message:'Send not confirmed; review before retrying'};
  }
  await s.from('rv_oh_campaigns').update(update).eq('checkin_id',job.checkin_id).eq('next_step',job.next_step).eq('status','processing');
  processed++;
 }
 return processed;
}
