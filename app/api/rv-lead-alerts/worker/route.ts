import {managedOutboundLive} from '@/lib/rv-outbound-182l';
import {createHash,timingSafeEqual} from 'node:crypto';
import {db,env,emailOK} from '@/lib/rv-mail-server';
import {deliverResend,resendSystemIdentity} from '@/lib/rv-resend-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const digest=(s:string)=>createHash('sha256').update(s).digest();
export async function POST(req:Request){
 try {
  const secret=env('RV_LEAD_ALERT_WORKER_SECRET');
  if(secret.length<32||!timingSafeEqual(digest(secret),digest(req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]||'')))return Response.json({error:'Unauthorized'},{status:401});
  if(!managedOutboundLive()||process.env.RV_RESEND_LEAD_ALERTS_ENABLED!=='true')return Response.json({error:'Managed lead alerts are not enabled'},{status:503});
  const sender=resendSystemIdentity();
  const origin=new URL(env('RV_MAIL_ORIGIN'));if(origin.protocol!=='https:')throw new Error('Invalid alert configuration');
  const store=db();
  const {data,error}=await store.rpc('rv167_claim_alert');if(error)throw new Error('Queue unavailable');
  const job=data?.[0];if(!job)return Response.json({processed:0});
  let status='unknown';
  try {
   const [receipt,user,inactive]=await Promise.all([
    store.from('rv163_lead_receipts').select('contact_id,owner_user_id').eq('lead_id',job.lead_id).eq('owner_user_id',job.owner_user_id).maybeSingle(),
    store.auth.admin.getUserById(job.owner_user_id),
    store.from('office_agents').select('user_id').eq('user_id',job.owner_user_id).eq('status','Inactive').limit(1)
   ]);
   if(receipt.error||user.error||inactive.error)throw new Error('Ownership verification unavailable');
   const u=user.data.user;
   if(!receipt.data?.contact_id||!u?.email||!u.email_confirmed_at||!emailOK(u.email)||inactive.data?.length||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))status='skipped';
   else {
    const contact=await store.from('crm_contacts').select('id').eq('id',receipt.data.contact_id).eq('user_id',job.owner_user_id).maybeSingle();
    if(contact.error)throw new Error('Contact check unavailable');
    if(!contact.data)status='skipped';
    else {
     const link=new URL('/workspace',origin).href;
     const subject='New Meta lead received — RealVolt CRM';
     const text=`A new Meta advertising inquiry has been recorded in your private CRM.\n\nSign in to review the contact and follow up:\n${link}\n\nRealVolt`;
     const reserved=await store.rpc('rv_mail_reserve',{p_user:job.owner_user_id,p_to:u.email,p_subject:subject,p_body:'RealVolt lead notification (content omitted)',p_contact:null,p_sender:sender.from});
     if(reserved.error||!reserved.data)throw new Error('Alert audit unavailable');
     const mailId=String(reserved.data);
     const result=await deliverResend({...sender,to:u.email,subject,text,idempotencyKey:'rv182g/lead/'+mailId},env('RESEND_API_KEY'));
     const logged=await store.from('rv_mail_outbox').update({status:result.status,provider_id:result.providerId??null}).eq('id',mailId).eq('user_id',job.owner_user_id).select('id').maybeSingle();
     if(logged.error||!logged.data)throw new Error('Alert delivery unconfirmed');status=result.status;
    }
   }
  } catch {status='unknown';}
  const saved=await store.from('rv167_lead_alerts').update({status,finished_at:new Date().toISOString()}).eq('lead_id',job.lead_id).eq('status','processing');
  if(saved.error)throw new Error('Alert status unavailable');
  return Response.json({processed:1,status});
 } catch {return Response.json({error:'Lead alert worker unavailable'},{status:500});}
}
