import {renderSignVoltMail} from './rv-signvolt-mail-206';
import {archiveSentFiles} from './rv-mail-archive-182n';
import {db,emailOK} from './rv-mail-server';
import {deliverResend,resendSystemIdentity,type ResendAttachment} from './rv-resend-server';
import {createHash} from 'node:crypto';
// Invoked only after the internal bridge's shared-secret check. Pilot only, one verified recipient.
export async function managedSignVolt(b:Record<string,unknown>,owner:string):Promise<Response>{
 if(!process.env.RV_RESEND_PILOT_USER_ID||owner!==process.env.RV_RESEND_PILOT_USER_ID.trim())throw new Error('SignVolt Resend pilot unavailable');
 const system=resendSystemIdentity();const store=db();
 const {data,error}=await store.auth.admin.getUserById(owner);
 const dest=data?.user?.email?.trim().toLowerCase();
 if(error||!data?.user?.email_confirmed_at||!dest||!emailOK(dest))throw new Error('Verified pilot recipient unavailable');
 const options=await store.rpc('rv182d_sender_options',{p_user:owner});
 const rows=options.data as {email:string;display_name:string;kind:string}[]|null;
 const identity=rows?.find(x=>x.email==='info@realvolt.ca'&&x.kind==='personal');
 if(options.error||!identity)throw new Error('Approved managed sender unavailable');
 if(b.action==='managed-signvolt-lookup')return Response.json({email:identity.email,recipient:dest,provider:'resend'});
 if(b.action!=='managed-signvolt-send'||b.expectedSender!==identity.email||typeof b.to!=='string'||b.to.trim().toLowerCase()!==dest)throw new Error('Pilot recipient or sender not authorized');
 const key=String(b.key||''),subject=String(b.subject||''),text=String(b.body||'');
 if(!/^signvolt-(invite|complete|code)\/[a-zA-Z0-9._/-]+$/.test(key)||key.length>256||!subject||subject.length>250||/[\r\n]/.test(subject)||!text||text.length>20000)throw new Error('Invalid SignVolt mail request');
 const attachments=(Array.isArray(b.attachments)?b.attachments:[]) as ResendAttachment[];
 if(attachments.length>2||attachments.some(a=>!a||typeof a.filename!=='string'||typeof a.content!=='string'))throw new Error('Invalid SignVolt attachments');
 if(!key.startsWith('signvolt-complete/')&&attachments.length)throw new Error('Unexpected attachments');
 const sender=key.startsWith('signvolt-code/')?system:{from:identity.email,name:identity.display_name};
 const payloadHash=createHash('sha256').update(JSON.stringify({owner,dest,key,subject,text,attachments,sender})).digest('hex');
 const attempt=await store.from('rv_mail_bridge_attempts').insert({request_key:key,user_id:owner,payload_hash:payloadHash});
 if(attempt.error){
  if(attempt.error.code!=='23505')throw new Error('Mail audit unavailable');
  const old=await store.from('rv_mail_bridge_attempts').select('user_id,payload_hash,status,outbox_id').eq('request_key',key).single();
  if(old.error||old.data.user_id!==owner||old.data.payload_hash!==payloadHash)throw new Error('Request mismatch');
  if(old.data.status==='accepted'&&old.data.outbox_id)return Response.json({status:'accepted',id:old.data.outbox_id});
  throw new Error('Prior attempt needs reconciliation; check Resend before retrying');
 }
 const reserved=await store.rpc('rv_mail_reserve',{p_user:owner,p_to:dest,p_subject:subject,p_body:'SignVolt system message (content omitted)',p_contact:null,p_sender:sender.from});
 if(reserved.error||!reserved.data)throw new Error('Mail limit or audit unavailable');
 const id=String(reserved.data);
 await archiveSentFiles('personal',id,attachments);let providerId:string|undefined;
 let status:'accepted'|'failed'|'unknown'='unknown';
 try{const result=await deliverResend({...sender,to:dest,subject,text,html:renderSignVoltMail(key,subject,text),attachments,idempotencyKey:key},process.env.RESEND_API_KEY!);status=result.status;providerId=result.providerId;}catch{status='failed';}
 const saved=await store.from('rv_mail_outbox').update({status,provider_id:providerId??null}).eq('id',id).eq('user_id',owner).select('id').maybeSingle();
 if(saved.error||!saved.data)throw new Error('Mail audit update failed; check Resend');
 const logged=await store.from('rv_mail_bridge_attempts').update({status,outbox_id:id}).eq('request_key',key).eq('user_id',owner).select('request_key').maybeSingle();
 if(logged.error||!logged.data||status!=='accepted')throw new Error('Sending not confirmed; check Resend before retrying');
 return Response.json({status,id});
}

