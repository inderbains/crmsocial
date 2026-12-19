import {renderSignVoltMail} from './rv-signvolt-mail-206';
import {archiveSentFiles} from './rv-mail-archive-182n';
// Only invoked by the authenticated server-to-server bridge. No signing tokens or OTPs in Sent.
import {createHash} from 'node:crypto';
import {db,emailOK,env} from './rv-mail-server';
import {managedOutboundLive,personalOutbound} from './rv-outbound-182l';
import {provisionManaged} from './rv-managed-mail-182f';
import {deliverResend,resendSystemIdentity,type ResendAttachment} from './rv-resend-server';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
export async function signVoltOutbound(b:Record<string,unknown>,owner:string):Promise<Response>{
 if(b.action==='managed-signvolt-v2-lookup'&&!managedOutboundLive())return Response.json({enabled:false});
 if(!managedOutboundLive()||!uuid.test(owner))throw new Error('General SignVolt delivery is disabled');
 const store=db(),account=await store.auth.admin.getUserById(owner),u=account.data?.user;
 const copy=u?.email?.trim().toLowerCase();
 if(account.error||!u?.email_confirmed_at||!copy||!emailOK(copy)||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))throw new Error('Active verified sender required');
 await provisionManaged(owner);
 const route=await personalOutbound(owner);
 if(b.action==='managed-signvolt-v2-lookup')return Response.json({enabled:true,email:route.identity.email,recipient:copy});
 if(b.action!=='managed-signvolt-v2-send')throw new Error('Unknown SignVolt action');
 const envelope=String(b.envelopeId||''),to=String(b.to||'').trim().toLowerCase(),key=String(b.key||''),subject=String(b.subject||''),text=String(b.body||'');
 if(!uuid.test(envelope)||!emailOK(to)||!subject||subject.length>250||/[\r\n]/.test(subject)||!text||text.length>20000||key.length>256)throw new Error('Invalid SignVolt mail');
 const [e,m]=await Promise.all([store.from('sign_envelopes').select('id,user_id,sender_email,status,expires_at,completed_at').eq('id',envelope).eq('user_id',owner).single(),store.from('rv182m_signvolt_transport').select('owner_id,sender,sender_copy').eq('envelope_id',envelope).eq('owner_id',owner).single()]);
 if(e.error||m.error||!e.data||!m.data||e.data.sender_email!==m.data.sender||route.identity.email!==m.data.sender||b.expectedSender!==m.data.sender)throw new Error('Signing sender changed or unavailable');
 const recipients=await store.from('sign_recipients').select('id,email,status,invited_at,otp_sent_at').eq('envelope_id',envelope);
 if(recipients.error||!recipients.data)throw new Error('Signer lookup unavailable');
 const r=recipients.data.find(x=>x.email.toLowerCase()===to&&key.split('/')[1]===x.id);
 const mode=key.split('/')[0];
 if(mode==='signvolt-invite'){
  if(!r||r.status!=='Invited'||!r.invited_at||Date.now()-Date.parse(r.invited_at)>120000||e.data.status!=='Sent'||Date.parse(e.data.expires_at)<=Date.now()||!/^signvolt-invite\/[0-9a-f-]{36}\/[0-9a-f]{64}$/i.test(key))throw new Error('Invitation not authorized');
 }else if(mode==='signvolt-code'){
  if(!r||!r.otp_sent_at||Date.now()-Date.parse(r.otp_sent_at)>120000||!['Sent','Completing','Completed'].includes(e.data.status)||!/^signvolt-code\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/i.test(key))throw new Error('Verification code not authorized');
 }else if(mode==='signvolt-complete'){
  // Existing SignVolt hashes the normalized recipient email using SHA-256.
  if(e.data.status!=='Completed'||key!==`signvolt-complete/${envelope}/${digest(to)}`||(!recipients.data.some(x=>x.email.toLowerCase()===to&&x.status==='Signed')&&!(to===m.data.sender_copy&&to===copy)))throw new Error('Completed document recipient not authorized');
 }else throw new Error('Unknown SignVolt message');
 const attachments=(Array.isArray(b.attachments)?b.attachments:[]) as ResendAttachment[];
 if((mode==='signvolt-complete'?attachments.length!==2:attachments.length!==0)||attachments.some(a=>!a||typeof a.filename!=='string'||typeof a.content!=='string'||! /^[A-Za-z0-9+/]+={0,2}$/.test(a.content)||Buffer.from(a.content,'base64').subarray(0,5).toString()!=='%PDF-'))throw new Error('Invalid SignVolt attachments');
 const sender=mode==='signvolt-code'?resendSystemIdentity():{from:route.identity.email,name:route.identity.display_name};
 const payload_hash=digest(JSON.stringify({owner,envelope,to,subject,text,key,attachments,sender}));
 const attempt=await store.from('rv_mail_bridge_attempts').insert({request_key:key,user_id:owner,payload_hash});
 if(attempt.error){
  if(attempt.error.code!=='23505')throw new Error('Mail audit unavailable');
  const old=await store.from('rv_mail_bridge_attempts').select('user_id,payload_hash,status,outbox_id').eq('request_key',key).single();
  if(old.error||old.data.user_id!==owner||old.data.payload_hash!==payload_hash)throw new Error('Request mismatch');
  if(old.data.status==='accepted'&&old.data.outbox_id)return Response.json({status:'accepted',id:old.data.outbox_id});
  throw new Error('Prior attempt requires reconciliation');
 }
 const reserve=await store.rpc('rv_mail_reserve',{p_user:owner,p_to:to,p_subject:subject,p_body:'SignVolt system message (private content omitted)',p_contact:null,p_sender:sender.from});
 if(reserve.error||!reserve.data)throw new Error('Mail limit or audit unavailable');
 const id=String(reserve.data);
 await archiveSentFiles('personal',id,attachments);let providerId:string|undefined;
 let status:'accepted'|'failed'|'unknown'='unknown';
 try{const result=await deliverResend({...sender,to,subject,text,html:renderSignVoltMail(key,subject,text),attachments,idempotencyKey:key},mode==='signvolt-code'?env('RESEND_API_KEY'):route.key,fetch,mode==='signvolt-code'?'realvolt.ca':route.domain);status=result.status;providerId=result.providerId;}catch{status='failed';}
 const saved=await store.from('rv_mail_outbox').update({status,provider_id:providerId??null}).eq('id',id).eq('user_id',owner).select('id').maybeSingle();
 const logged=await store.from('rv_mail_bridge_attempts').update({status,outbox_id:id}).eq('request_key',key).eq('user_id',owner).select('request_key').maybeSingle();
 if(saved.error||!saved.data||logged.error||!logged.data||status!=='accepted')throw new Error('Delivery not confirmed; check Sent and Resend');
 return Response.json({status,id});
}

