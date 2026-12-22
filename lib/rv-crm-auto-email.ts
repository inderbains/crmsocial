import {fillTemplate,type ContactPreview} from './rv-automation';
import {db,emailOK} from './rv-mail-server';
import {managedOutboundLive,personalOutbound} from './rv-outbound-182l';
import {assertNotUnsubscribed,marketingBody} from './rv-mail-consent';
import {deliverResend} from './rv-resend-server';

// A dedicated CRM gate prevents enabling automatic client mail as a side effect of other mail settings.
export const automaticCrmEmailLive=()=>process.env.RV_CRM_AUTOMATIC_EMAIL_LIVE==='true'&&managedOutboundLive();

export const sampleContact={full_name:'Alex Client',contact_type:'Buyer',preferred_area:'Surrey',stage:'New'};
export function renderAutoEmail(config:Record<string,unknown>,contact:ContactPreview){
 const subject=fillTemplate(typeof config.subject==='string'?config.subject:'',contact).trim();
 const body=fillTemplate(typeof config.body==='string'?config.body:'',contact).trim();
 if(!subject||subject.length>180||/[\r\n]/.test(subject)||!body||body.length>5000)throw new Error('Email subject or body invalid (180 / 5,000 characters)');
 return {subject,body};
}
type Contact=ContactPreview&{id:string;user_id:string;email:string;communication_consent:string};
type Result={status:'accepted'|'blocked'|'failed'|'unknown';message:string};
const output=(status:Result['status'],message:string):Result=>({status,message});
export async function sendAutomatedEmail(jobId:string,c:Contact,config:Record<string,unknown>):Promise<Result>{
 const store=db();
 // Recover a recorded result without making another provider request.
 const previous=await store.from('rv_mail_outbox').select('id,status').eq('rv_auto_job_id',jobId).eq('user_id',c.user_id).maybeSingle();
 if(previous.error)throw new Error('Email audit unavailable; install SQL 227');
 if(previous.data){
  if(previous.data.status==='accepted')return output('accepted','Email accepted by Resend');
  if(previous.data.status==='pending')await store.from('rv_mail_outbox').update({status:'unknown'}).eq('id',previous.data.id).eq('user_id',c.user_id).eq('status','pending');
  return output(previous.data.status==='failed'?'failed':'unknown','Prior email attempt not confirmed; check Sent before manually retrying');
 }
 if(!automaticCrmEmailLive())return output('blocked','Automatic CRM delivery is disabled on the server');
 const to=String(c.email||'').trim().toLowerCase();
 if(c.communication_consent!=='Opted in'||!emailOK(to))return output('blocked','Email skipped: recorded opt-in and valid email required');
 try{await assertNotUnsubscribed(c.user_id,to);}catch(e){
  if(e instanceof Error&&e.message==='Recipient has unsubscribed from marketing')return output('blocked','Email skipped: recipient unsubscribed');
  throw e;
 }
 const {subject,body}=renderAutoEmail(config,c);
 const senderName=typeof config.senderName==='string'?config.senderName.trim():'',mailingAddress=typeof config.mailingAddress==='string'?config.mailingAddress.trim():'';
 const {identity,key,domain}=await personalOutbound(c.user_id);
 const fullBody=await marketingBody(c.user_id,to,c.id,body,senderName,mailingAddress);
 const reserved=await store.rpc('rv227_reserve_auto_email',{p_job:jobId,p_to:to,p_subject:subject,p_body:fullBody,p_sender:identity.email});
 if(reserved.error||!reserved.data)throw new Error('Email reservation unavailable or sending limit reached');
 const reservation=reserved.data as {state:string;id?:string;status?:string;reason?:string};
 if(reservation.state==='blocked')return output('blocked',reservation.reason||'Email no longer eligible');
 if(reservation.state==='existing')return reservation.status==='accepted'?output('accepted','Email accepted by Resend'):output(reservation.status==='failed'?'failed':'unknown','Prior email attempt not confirmed; check Sent');
 if(reservation.state!=='reserved'||!reservation.id)throw new Error('Email audit reservation invalid');
 const id=reservation.id;
 // Once reserved, no error may cause a second dispatch.
 let result:Awaited<ReturnType<typeof deliverResend>>;
 try{result=await deliverResend({from:identity.email,name:identity.display_name,to,subject,text:fullBody,idempotencyKey:'rv227/auto/'+jobId},key,fetch,domain);}
 catch{result={status:'unknown'};}
 const logged=await store.from('rv_mail_outbox').update({status:result.status,provider_id:result.providerId??null}).eq('id',id).eq('user_id',c.user_id).eq('status','pending').select('id').maybeSingle();
 if(logged.error||!logged.data)return output('unknown','Email audit update uncertain; check Sent and Resend');
 return result.status==='accepted'?output('accepted','Email accepted by Resend'):output(result.status,'Email '+result.status+'; check Sent and Resend before retrying');
}
