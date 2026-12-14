import {db,emailOK,env} from './rv-mail-server';
import {deliverResend,resendSystemIdentity} from './rv-resend-server';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function managedSystem(b:Record<string,unknown>,owner:string){
 const store=db(),system=resendSystemIdentity();const to=String(b.to||'').trim(),text=String(b.body||''),request=String(b.requestId||'');
 if(!uuid.test(owner)||!uuid.test(request)||!emailOK(to)||!text||text.length>20000)throw new Error('Invalid system mail');
 const user=await store.auth.admin.getUserById(owner);const u=user.data?.user;
 if(user.error||!u?.email_confirmed_at||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))throw new Error('Account unavailable');
 if(b.action==='managed-agent-invite'){
  const profile=String(b.profileId||'');if(!uuid.test(profile)||system.from!=='notifications@realvolt.ca')throw new Error('Invitation configuration unavailable');
  const a=await store.from('office_agents').select('id,brokerage_id,email,status,user_id').eq('id',profile).single();
  if(a.error||!a.data||a.data.status!=='Invited'||a.data.user_id||String(a.data.email).trim().toLowerCase()!==to.toLowerCase())throw new Error('Invitation unavailable');
  const subject='Your brokerage invitation to RealVolt';const html=typeof b.html==='string'&&b.html.length<=30000?b.html:undefined;
  const reserve=await store.rpc('rv182g_reserve_brokerage',{p_user:owner,p_brokerage:a.data.brokerage_id,p_sender:system.from,p_recipient:to,p_subject:subject,p_request:request,p_profile:profile});
  if(reserve.error||!reserve.data)throw new Error('Invitation authorization or audit unavailable');const id=String(reserve.data);
  const result=await deliverResend({...system,to,subject,text,html,idempotencyKey:'rv182g/invite/'+id},env('RESEND_API_KEY'));
  const saved=await store.from('rv_brokerage_mail_log').update({status:result.status,provider_id:result.providerId??null}).eq('id',id).eq('brokerage_id',a.data.brokerage_id).select('id').maybeSingle();
  if(saved.error||!saved.data||result.status!=='accepted')throw new Error('Invitation delivery unconfirmed; check brokerage Sent before retrying');return Response.json({status:'accepted',id});
 }
 // This action is only reachable by the secret-authenticated Edge bridge after the platform OTP RPC authorizes the session.
 if(b.action==='managed-platform-code'){
  if(!u.email||u.email.toLowerCase()!==to.toLowerCase())throw new Error('Verification recipient unavailable');
  const subject='RealVolt admin verification code';
  const result=await deliverResend({...system,to,subject,text,idempotencyKey:'rv182g/security/'+request},env('RESEND_API_KEY'));
  if(result.status!=='accepted')throw new Error('Verification email unavailable');return Response.json({status:'accepted'});
 }
 throw new Error('Invalid system mail action');
}
