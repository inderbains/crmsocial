import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {managedOutboundLive} from '@/lib/rv-outbound-182l';
import {buyerGuideForEvent} from '@/lib/rv-open-house-campaign';
import {buyerGuideSections,validateBuyerGuide,validateGuideBranding,defaultGuideBranding} from '@/lib/rv-buyer-guide.mjs';
import {defaultSteps,validateCampaignSteps} from '@/lib/rv-open-house-campaign-config.mjs';
import {validEventId,type OpenHouseEvent} from '@/lib/open-house';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function context(req:Request,eventId:string){
 const user=await actor(req);
 if(!validEventId(eventId))throw new Error('Invalid open house.');
 const s=db(),event=await s.from('open_house_events').select('*').eq('id',eventId).eq('user_id',user.id).maybeSingle();
 if(event.error||!event.data)throw new Error('Open house unavailable.');
 return {s,event:event.data as OpenHouseEvent,user};
}
const reply=(error:string,status=400)=>Response.json({error},{status});
export async function GET(req:Request){
 try{
  const eventId=new URL(req.url).searchParams.get('event')||'',{s,user}=await context(req,eventId);
  const [settings,campaigns]=await Promise.all([
   s.from('rv_oh_campaign_settings').select('enabled,mailing_address,steps,guide,guide_branding').eq('event_id',eventId).eq('user_id',user.id).maybeSingle(),
   s.from('rv_oh_campaigns').select('checkin_id,next_step,status,due_at,history,stop_reason').eq('event_id',eventId).eq('user_id',user.id).order('created_at',{ascending:false}).limit(500)
  ]);
  if(settings.error||campaigns.error)return reply('Campaign database update is not available yet.',503);
  return Response.json({settings:settings.data?{...settings.data,guide:validateBuyerGuide(settings.data.guide),guide_branding:validateGuideBranding(settings.data.guide_branding)}:{enabled:false,mailing_address:'',steps:defaultSteps,guide:buyerGuideSections,guide_branding:defaultGuideBranding},campaigns:campaigns.data,live:managedOutboundLive()});
 }catch{return reply('Open house campaign unavailable.',403);}
}
export async function POST(req:Request){
 try{
  const raw=await req.text();
  if(raw.length>60_000)return reply('Campaign settings are too large.');
  const body=JSON.parse(raw),{s,event,user}=await context(req,body.eventId||'');
  if(body.action==='preview'){
   const guide=validateBuyerGuide(body.guide);
   const pdf=await buyerGuideForEvent(s,event,guide,true,validateGuideBranding(body.guide_branding));
   return new Response(new Uint8Array(pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="RealVolt-Buyers-Guide.pdf"','Cache-Control':'private, no-store'}});
  }
  if(body.action==='stop'){
   if(typeof body.checkinId!=='string'||!validEventId(body.checkinId))return reply('Invalid visitor.');
   const stopped=await s.from('rv_oh_campaigns').update({status:'cancelled',stop_reason:'Stopped by host'}).eq('checkin_id',body.checkinId).eq('event_id',event.id).eq('user_id',user.id).in('status',['queued','processing']).select('checkin_id').maybeSingle();
   if(stopped.error||!stopped.data)return reply('Campaign is not active or has already ended.',409);
   return Response.json({ok:true});
  }
  if(body.action!=='save'||typeof body.enabled!=='boolean')return reply('Invalid campaign action.');
  const steps=validateCampaignSteps(body.steps),guide=validateBuyerGuide(body.guide),guide_branding=validateGuideBranding(body.guide_branding);
  const address=typeof body.mailing_address==='string'?body.mailing_address.trim():'';
  if(address.length>500||body.enabled&&address.length<10)return reply('Enter your real business mailing address for marketing emails.');
  if(body.enabled&&(!managedOutboundLive()||!event.auto_thank_you||!event.sheet_path||!event.agent_name?.trim()||!emailOK(event.agent_email?.trim()||'')))return reply('Enable thank-you emails, upload the public MLS sheet and complete the agent contact details first.');
  // Validate actual PDF layout before accepting edited copy. No send occurs.
  await buyerGuideForEvent(s,event,guide,true,validateGuideBranding(body.guide_branding));
  const prior=await s.from('rv_oh_campaign_settings').select('enabled,enabled_since').eq('event_id',event.id).eq('user_id',user.id).maybeSingle();
  if(prior.error)return reply('Campaign database update is not available yet.',503);
  const now=new Date().toISOString();
  const saved=await s.from('rv_oh_campaign_settings').upsert({event_id:event.id,user_id:user.id,enabled:body.enabled,mailing_address:address,steps,guide,guide_branding,updated_at:now,enabled_since:prior.data?.enabled&&body.enabled?prior.data.enabled_since:now},{onConflict:'event_id'});
  if(saved.error)return reply('Unable to save campaign settings.',503);
  if(!body.enabled){
   const stopped=await s.from('rv_oh_campaigns').update({status:'cancelled',stop_reason:'Campaign disabled by host'}).eq('user_id',user.id).eq('event_id',event.id).in('status',['queued','processing']);
   if(stopped.error)return reply('Campaign disabled; status refresh unavailable.',503);
  }
  return Response.json({ok:true});
 }catch(err){
  const message=(err as Error).message;
  return reply(/guide|chapter|campaign steps|five steps/i.test(message)?message:'Campaign request could not be completed.');
 }
}
