import {createHash,timingSafeEqual} from 'node:crypto';
import {db,env,emailOK} from '@/lib/rv-mail-server';
import {smtpTransport} from '@/lib/rv-mail-smtp';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const digest=(s:string)=>createHash('sha256').update(s).digest();
export async function POST(req:Request){
 try {
  const secret=env('RV_LEAD_ALERT_WORKER_SECRET');
  if(secret.length<32||!timingSafeEqual(digest(secret),digest(req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]||'')))return Response.json({error:'Unauthorized'},{status:401});
  const sender=env('RV_LEAD_ALERT_SMTP_EMAIL'),host=env('RV_LEAD_ALERT_SMTP_HOST'),port=Number(env('RV_LEAD_ALERT_SMTP_PORT')),password=env('RV_LEAD_ALERT_SMTP_PASSWORD');
  const origin=new URL(env('RV_MAIL_ORIGIN'));if(origin.protocol!=='https:'||!emailOK(sender))throw new Error('Invalid alert configuration');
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
     const transport=await smtpTransport({host,port,email:sender,password});
     try {
      const link=new URL('/workspace',origin).href;
      const result=await transport.sendMail({from:{name:'RealVolt',address:sender},to:u.email,subject:'New Meta lead received — RealVolt CRM',text:`A new Meta advertising inquiry has been recorded in your private CRM.\n\nSign in to review the contact and follow up:\n${link}\n\nRealVolt`,messageId:`<rv167-${job.lead_id}@${sender.split('@')[1]}>`});
      status=result.accepted.length?'accepted':'failed';
     } finally {transport.close();}
    }
   }
  } catch {status='unknown';}
  const saved=await store.from('rv167_lead_alerts').update({status,finished_at:new Date().toISOString()}).eq('lead_id',job.lead_id).eq('status','processing');
  if(saved.error)throw new Error('Alert status unavailable');
  return Response.json({processed:1,status});
 } catch {return Response.json({error:'Lead alert worker unavailable'},{status:500});}
}
