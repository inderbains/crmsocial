import {actor,db} from '@/lib/rv-mail-server';
import {buyerGuideForEvent} from '@/lib/rv-open-house-campaign';
import {buyerGuideSections,validateBuyerGuide,defaultGuideBranding} from '@/lib/rv-buyer-guide.mjs';
import {defaultSteps} from '@/lib/rv-open-house-campaign-config.mjs';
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
   s.from('rv_oh_campaign_settings').select('guide').eq('event_id',eventId).eq('user_id',user.id).maybeSingle(),
   s.from('rv_oh_campaigns').select('checkin_id,next_step,status,due_at,history,stop_reason').eq('event_id',eventId).eq('user_id',user.id).order('created_at',{ascending:false}).limit(500)
  ]);
  if(settings.error||campaigns.error)return reply('Buyer’s guide database update is not available yet.',503);
  return Response.json({guide:settings.data?validateBuyerGuide(settings.data.guide):buyerGuideSections,campaigns:campaigns.data});
 }catch{return reply('Buyer’s guide unavailable.',403);}
}
export async function POST(req:Request){
 try{
  const raw=await req.text();
  if(raw.length>60000)return reply('Guide is too large.');
  const body=JSON.parse(raw),{s,event,user}=await context(req,body.eventId||'');
  if(body.action!=='preview'&&body.action!=='save-guide')return reply('Invalid guide action.');
  const guide=validateBuyerGuide(body.guide);
  const pdf=await buyerGuideForEvent(s,event,guide,false,defaultGuideBranding);
  if(body.action==='preview')return new Response(new Uint8Array(pdf),{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="RealVolt-Buyers-Guide.pdf"','Cache-Control':'private, no-store'}});
  const prior=await s.from('rv_oh_campaign_settings').select('enabled,enabled_since,mailing_address,steps').eq('event_id',event.id).eq('user_id',user.id).maybeSingle();
  if(prior.error)return reply('Guide settings unavailable.',503);
  // Editing the guide never enables/disables a campaign or changes already queued visitors.
  const saved=await s.from('rv_oh_campaign_settings').upsert({event_id:event.id,user_id:user.id,enabled:prior.data?.enabled??false,enabled_since:prior.data?.enabled_since??new Date().toISOString(),mailing_address:prior.data?.mailing_address??'',steps:prior.data?.steps??defaultSteps,guide,guide_branding:defaultGuideBranding,updated_at:new Date().toISOString()},{onConflict:'event_id'});
  if(saved.error)return reply('Unable to save guide.',503);
  return Response.json({ok:true});
 }catch(err){const message=(err as Error).message;return reply(/guide|chapter/i.test(message)?message:'Guide request could not be completed.');}
}
