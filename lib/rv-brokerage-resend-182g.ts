import {brokerageAddressCandidates} from './brokerage-address.mjs';
import {archiveSentFiles} from './rv-mail-archive-182n';
import {provisionManaged} from './rv-managed-mail-182f';
import {managedOutboundLive} from './rv-outbound-182l';
import {db,emailOK,env} from './rv-mail-server';
import {customSendingKey} from './rv-custom-domain-182k';
import {deliverResend,type ResendAttachment} from './rv-resend-server';
export const brokeragePilot=(id:string)=>!!process.env.RV_RESEND_BROKERAGE_PILOT_ID?.trim()&&id===process.env.RV_RESEND_BROKERAGE_PILOT_ID.trim();
export async function brokerageSender(user:string,id:string){
 if(managedOutboundLive())await provisionManaged(user,id);
 const store=db();
 const lookup=async()=>{const r=await store.rpc('rv182g_brokerage_sender',{p_user:user,p_brokerage:id});const rows=r.data as {id:string;email:string;display_name:string}[]|null;if(r.error||!rows||rows.length!==1||!emailOK(rows[0].email))throw new Error('Assign one approved managed brokerage sender');return rows[0]};
 let sender=await lookup();
 // Shorten original system addresses only; retain existing chosen aliases and
 // verified custom domains. The authorized RPC preserves the old inbound alias.
 if(sender.email==='office-'+id.replaceAll('-','')+'@realvolt.ca'){
  const b=await store.from('brokerages').select('name').eq('id',id).single();
  if(!b.error&&b.data?.name){
   for(const local of brokerageAddressCandidates(b.data.name,id)){
    const claimed=await store.rpc('rv218_brokerage_profile',{p_user:user,p_brokerage:id,p_local:local});
    if(!claimed.error){sender=await lookup();break}
   }
   // In a concurrent claim, return the committed shared address.
   sender=await lookup();
  }
 }
 return sender;
}
export async function brokerageRecipient(user:string,to:string){
 const r=await db().auth.admin.getUserById(user);const verified=r.data?.user?.email;
 if(r.error||!r.data?.user?.email_confirmed_at||!verified||(r.data.user.banned_until&&Date.parse(r.data.user.banned_until)>Date.now())||!emailOK(to))throw new Error('Verified active account and valid recipient required');
 if(!managedOutboundLive()&&to.toLowerCase()!==verified.toLowerCase())throw new Error('Brokerage pilot: use your verified admin email as the test recipient');
}
export async function sendBrokerage(user:string,id:string,expected:string,to:string,subject:string,text:string,requestId:string,attachments:ResendAttachment[]=[],branding?:{html:string;inlineLogo?:ResendAttachment},reviewed?:{existingMailId?:string}){
 const sender=await brokerageSender(user,id);if(sender.email!==expected)throw new Error('Brokerage sender changed; prepare the message again');
 await brokerageRecipient(user,to);const store=db();
 const transport=sender.email.endsWith('@realvolt.ca')?{key:env('RESEND_API_KEY'),domain:'realvolt.ca'}:await customSendingKey(user,id,sender.email);
 // Closing packets are already durably archived and hash-verified in private Storage.
 // Keep the original archive path for ordinary brokerage messages only.
 let mailId=reviewed?.existingMailId;
 if(!mailId){
  const reserve=await store.rpc('rv182g_reserve_brokerage',{p_user:user,p_brokerage:id,p_sender:sender.email,p_recipient:to,p_subject:subject,p_request:requestId});
  if(reserve.error||!reserve.data)throw new Error('Sending permission changed, duplicate request or limit reached');
  mailId=String(reserve.data);
 }
 if(reviewed){
  // Claim once BEFORE contacting Resend. A pending record has not attempted delivery via this path.
  // Unknown outcomes cannot be automatically retried; the same provider idempotency key remains.
  const claim=await store.from('rv_brokerage_mail_log').update({status:'unknown',body:text}).eq('id',mailId).eq('brokerage_id',id).eq('request_id',requestId).eq('status','pending').select('id').maybeSingle();
  if(claim.error||!claim.data)throw new Error('Mail attempt already claimed; check Sent history before retrying');
 }else{
  try{await archiveSentFiles('brokerage',mailId,attachments)}catch(e){
   await store.from('rv_brokerage_mail_log').update({status:'failed',body:text}).eq('id',mailId).eq('brokerage_id',id).eq('status','pending');
   throw new Error('Attachment archive unavailable; email was not submitted');
  }
 }
 let providerId:string|undefined;let status:'accepted'|'failed'|'unknown'='unknown';let httpStatus:number|undefined;
 try{const result=await deliverResend({from:sender.email,name:sender.display_name,to,subject,text,html:branding?.html,replyTo:sender.email,attachments:[...attachments,...(branding?.inlineLogo?[branding.inlineLogo]:[])].map(a=>({...a,filename:a.filename.replace(/[^A-Za-z0-9._-]/g,'_')})),idempotencyKey:'rv182g/brokerage/'+mailId},transport.key,fetch,transport.domain);status=result.status;providerId=result.providerId;httpStatus=result.httpStatus;}catch{status='failed';}
 const saved=await store.from('rv_brokerage_mail_log').update({status,provider_id:providerId??null,body:text}).eq('id',mailId).eq('brokerage_id',id).select('id').maybeSingle();
 if(saved.error||!saved.data)throw new Error('Mail history update failed; check Sent before retrying');
 if(status==='failed')throw new Error(httpStatus?'Resend rejected this email (HTTP '+httpStatus+'). Check mailbox settings or attachments.':'Email validation failed before sending. Check your sender, recipient and attachments.');
 if(status!=='accepted')throw new Error('Provider acceptance not confirmed'+(httpStatus?' (HTTP '+httpStatus+')':'')+'; check Sent history before retrying');
 return {status,id:mailId};
}
