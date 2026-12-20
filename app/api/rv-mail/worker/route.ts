import {runAutomationBatch} from '@/lib/rv-crm-automation-worker';
import {managedOutboundLive} from '@/lib/rv-outbound-182l';
import {processWelcome} from '@/lib/rv-onboarding-mail-188';
import {assertNotUnsubscribed} from '@/lib/rv-mail-consent';
import {createHash,timingSafeEqual} from 'node:crypto';
import {db,env,sendMail} from '@/lib/rv-mail-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const hash=(s:string)=>createHash('sha256').update(s).digest();
export async function POST(req:Request){
 try{const secret=env('RV_MAIL_WORKER_SECRET');const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]||'';if(secret.length<32||!timingSafeEqual(hash(secret),hash(token)))return Response.json({error:'Unauthorized'},{status:401});
 // Transactional onboarding is separate from the marketing-email release gate.
 let welcomeProcessed=0;try{const welcome=await processWelcome();if(welcome.status!=='not-claimed')welcomeProcessed=1;}catch{/* No uncertain welcome job is automatically resent. */}
 // Reuse the authenticated mail scheduler if the separate CRM cron is not installed.
 // A short batch bounds the additional work; the job claim RPC prevents concurrent duplicates.
 let automationProcessed=0;try{const batch=await runAutomationBatch(1,false);if(batch.ok){const info=await batch.json();automationProcessed=Number(info.completed||0);}}catch{/* Keep ordinary scheduled mail independent of CRM automation. */}
 if(!managedOutboundLive())return Response.json({processed:0,welcomeProcessed,automationProcessed,paused:true});
 const s=db();const stale=await s.from('rv_mail_schedule').update({status:'unknown',finished_at:new Date().toISOString()}).eq('status','processing').lt('claimed_at',new Date(Date.now()-30*60000).toISOString());if(stale.error)throw new Error('Schedule recovery unavailable');const r=await s.from('rv_mail_schedule').select('*').eq('status','queued').lte('due_at',new Date().toISOString()).order('due_at').limit(3);if(r.error)throw new Error('Schedule unavailable');let processed=0;
 for(const job of r.data){const claim=await s.from('rv_mail_schedule').update({status:'processing',claimed_at:new Date().toISOString()}).eq('id',job.id).eq('status','queued').select('id').maybeSingle();if(claim.error||!claim.data)continue;let status='unknown';try{if(job.open_house_checkin_id){const v=await s.from('open_house_checkins').select('event_id,owner_user_id,visitor_email,marketing_consent,contact_id').eq('id',job.open_house_checkin_id).eq('owner_user_id',job.user_id).maybeSingle();if(v.error||!v.data||!v.data.marketing_consent||v.data.contact_id!==job.contact_id||v.data.visitor_email!==job.recipient)throw new Error('Visitor consent changed');const e=await s.from('open_house_events').select('auto_thank_you').eq('id',v.data.event_id).eq('user_id',job.user_id).maybeSingle();if(e.error||!e.data?.auto_thank_you||Date.now()-new Date(job.due_at).getTime()>24*3600000)throw new Error('Automatic follow-up disabled or expired');}if(job.contact_id){const c=await s.from('crm_contacts').select('email,communication_consent').eq('id',job.contact_id).eq('user_id',job.user_id).single();if(c.error||c.data?.email?.trim()!==job.recipient||c.data?.communication_consent!=='Opted in')throw new Error('Contact changed');}await assertNotUnsubscribed(job.user_id,job.recipient);const result=await sendMail(job.user_id,job.recipient,job.subject,job.body,job.contact_id,[],false,job.sender);status=result.status;}catch{status='unknown';}await s.from('rv_mail_schedule').update({status,finished_at:new Date().toISOString()}).eq('id',job.id).eq('status','processing');processed++;}return Response.json({processed,welcomeProcessed,automationProcessed});
 }catch{return Response.json({error:'Worker unavailable'},{status:500});}
}
