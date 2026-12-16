import {db,emailOK,env} from './rv-mail-server';
import {clerkClient} from '@clerk/nextjs/server';
import {clerkMembershipPilotEnabled} from './rv-clerk-production-183';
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
  const subject='Your brokerage invitation to RealVolt';let html=typeof b.html==='string'&&b.html.length<=30000?b.html:undefined;let inviteText=text;
  const reserve=await store.rpc('rv182g_reserve_brokerage',{p_user:owner,p_brokerage:a.data.brokerage_id,p_sender:system.from,p_recipient:to,p_subject:subject,p_request:request,p_profile:profile});
  if(reserve.error||!reserve.data)throw new Error('Invitation authorization or audit unavailable');const id=String(reserve.data);
  if(clerkMembershipPilotEnabled()){
   // The existing service-side reservation and brokerage-admin check must pass before Clerk creates an invitation.
   const pre=await store.rpc('rv_invitation_preflight_092',{p_profile:profile,p_admin:owner});
   if(pre.error||!pre.data)throw new Error('Reserved invitation identity unavailable');
   const native=await store.auth.admin.getUserById(String(pre.data));
   if(native.error||native.data.user?.app_metadata?.rv_invite_profile!==profile||native.data.user.email?.toLowerCase()!==to.toLowerCase())throw new Error('Reserved invitation identity did not match');
   // Use the same approved Resend system sender. Do not send a second Clerk email or disclose the ticket.
   const clerk=await clerkClient();
   let link:string;
   try{
    // Retry an invitation only if Clerk already bound it to this exact reserved profile and native identity.
    const pending=await clerk.invitations.getInvitationList({query:to,status:'pending',limit:100});
    const sameEmail=pending.data.filter(i=>i.emailAddress.toLowerCase()===to.toLowerCase());
    const bound=sameEmail.filter(i=>i.publicMetadata?.rv_invite_profile===profile&&i.publicMetadata?.rv_invite_uid===String(pre.data));
    if(sameEmail.length>1 || (sameEmail.length===1 && bound.length!==1))throw new Error('Conflicting invitation');
    const issued=bound[0]||await clerk.invitations.createInvitation({
     emailAddress:to,redirectUrl:'https://realvolt.ca/register/?plan=agent&invited=1&profile='+encodeURIComponent(profile),
     notify:false,ignoreExisting:false,expiresInDays:14,
     publicMetadata:{rv_invite_profile:profile,rv_invite_uid:String(pre.data)}
    });
    if(!issued.url||issued.emailAddress.toLowerCase()!==to.toLowerCase())throw new Error('Missing invitation');
    const url=new URL(issued.url);
    if(url.protocol!=='https:'||url.username||url.password)throw new Error('Invalid invitation');
    link=url.href;
   }catch{throw new Error('Clerk invitation unavailable. Check the invitation status before retrying.');}
   const escaped=link.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
   inviteText='Your brokerage has invited you to RealVolt. Create your secure Clerk login and review your brokerage terms before accepting.\n\n'+link+'\n\nIf you did not expect this invitation, contact your brokerage. Keep this link private.';
   html='<div style="font-family:Arial,sans-serif;color:#193e32;padding:24px"><h1>Welcome to RealVolt</h1><p>Your brokerage has invited you. Create your secure account and review your brokerage terms.</p><p><a style="background:#193e32;color:white;padding:14px 22px;border-radius:8px;text-decoration:none" href="'+escaped+'">Accept invitation</a></p><p>Keep this invitation private.</p></div>';
  }
  const result=await deliverResend({...system,to,subject,text:inviteText,html,idempotencyKey:'rv182g/invite/'+id},env('RESEND_API_KEY'));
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
