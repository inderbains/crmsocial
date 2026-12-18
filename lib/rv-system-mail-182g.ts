import {db,emailOK,env} from './rv-mail-server';
import {createClerkClient} from '@clerk/nextjs/server';
import {clerkMembershipPilotEnabled} from './rv-clerk-production-183';
import {deliverResend,resendSystemIdentity} from './rv-resend-server';
import {onboardingBrand,onboardingTransport} from './rv-onboarding-mail-188';
import {headerName,renderOnboarding} from './rv-onboarding-brand-188';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Report a fixed stage and numeric provider status only. Never log the error body,
// email, headers, credentials, or invitation ticket.
function invitationFailure(stage:string,error:unknown){
 const status=typeof error==='object'&&error!==null&&'status' in error?error.status:undefined;
 console.error('[RV_INVITE_12]',stage,typeof status==='number'&&Number.isInteger(status)&&status>=400&&status<=599?status:'no-http-status');
}
function invitationSecret(){
 const key=process.env.CLERK_SECRET_KEY||'';
 if(!/^sk_live_[A-Za-z0-9_+\/=-]+$/.test(key))throw new Error('Invalid production Clerk secret configuration');
 return key;
}
export async function managedSystem(b:Record<string,unknown>,owner:string){
 const store=db(),system=resendSystemIdentity();const to=String(b.to||'').trim(),text=String(b.body||''),request=String(b.requestId||'');
 if(!uuid.test(owner)||!uuid.test(request)||!emailOK(to)||!text||text.length>20000)throw new Error('Invalid system mail');
 const user=await store.auth.admin.getUserById(owner);const u=user.data?.user;
 if(user.error||!u?.email_confirmed_at||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))throw new Error('Account unavailable');
 if(b.action==='managed-agent-invite'){
  let stage='profile';
  try {
  const profile=String(b.profileId||'');if(!uuid.test(profile)||system.from!=='notifications@realvolt.ca')throw new Error('Invitation configuration unavailable');
  const a=await store.from('office_agents').select('id,brokerage_id,email,status,user_id,full_name').eq('id',profile).single();
  if(a.error||!a.data||a.data.status!=='Invited'||a.data.user_id||String(a.data.email).trim().toLowerCase()!==to.toLowerCase())throw new Error('Invitation unavailable');
  stage='branding';
  const brand=await onboardingBrand(a.data.brokerage_id),transport=await onboardingTransport(brand,a.data.brokerage_id,owner);
  const subject=headerName(brand.name)+' — invitation to join RealVolt';let link:string;
  stage='audit-reservation';
  const reserve=await store.rpc(transport.custom?'rv188_reserve_custom_invite':'rv182g_reserve_brokerage',{p_user:owner,p_brokerage:a.data.brokerage_id,p_sender:transport.from,p_recipient:to,p_subject:subject,p_request:request,p_profile:profile});
  if(reserve.error||!reserve.data)throw new Error('Invitation authorization or audit unavailable');const id=String(reserve.data);
  if(clerkMembershipPilotEnabled()){
   // The existing service-side reservation and brokerage-admin check must pass before Clerk creates an invitation.
   stage='identity-preflight';
   const pre=await store.rpc('rv_invitation_preflight_092',{p_profile:profile,p_admin:owner});
   if(pre.error||!pre.data)throw new Error('Reserved invitation identity unavailable');
   stage='reserved-identity';
   const native=await store.auth.admin.getUserById(String(pre.data));
   if(native.error||native.data.user?.app_metadata?.rv_invite_profile!==profile||native.data.user.email?.toLowerCase()!==to.toLowerCase())throw new Error('Reserved invitation identity did not match');
   // Use the same approved Resend system sender. Do not send a second Clerk email or disclose the ticket.
   stage='clerk-server-key';
   const clerk=createClerkClient({secretKey:invitationSecret()});
   {
    // Retry an invitation only if Clerk already bound it to this exact reserved profile and native identity.
    stage='clerk-list-invitations';
    const pending=await clerk.invitations.getInvitationList({query:to,status:'pending',limit:100});
    const sameEmail=pending.data.filter(i=>i.emailAddress.toLowerCase()===to.toLowerCase());
    const bound=sameEmail.filter(i=>i.publicMetadata?.rv_invite_profile===profile&&i.publicMetadata?.rv_invite_uid===String(pre.data));
    stage='clerk-invitation-conflict';
    if(sameEmail.length>1 || (sameEmail.length===1 && bound.length!==1))throw new Error('Conflicting invitation');
    stage='clerk-create-invitation';
    const issued=bound[0]||await clerk.invitations.createInvitation({
     emailAddress:to,redirectUrl:'https://realvolt.ca/register/?plan=agent&invited=1&profile='+encodeURIComponent(profile),
     notify:false,ignoreExisting:false,expiresInDays:14,
     publicMetadata:{rv_invite_profile:profile,rv_invite_uid:String(pre.data)}
    });
    stage='clerk-invitation-link';
    if(!issued.url||issued.emailAddress.toLowerCase()!==to.toLowerCase())throw new Error('Missing invitation');
    const url=new URL(issued.url);
    if(url.protocol!=='https:'||url.username||url.password)throw new Error('Invalid invitation');
    link=url.href;
   }
  }else{
   // The legacy edge bridge supplies a reserved one-time activation URL. Never use arbitrary caller HTML.
   const match=text.match(/https:\/\/[^\s]+/);
   if(!match)throw new Error('Invitation link unavailable');
   const url=new URL(match[0]);if(url.origin!=='https://realvolt.ca'||url.pathname!=='/'||url.searchParams.get('rv_agent')!=='activate'||url.searchParams.get('invite')!==profile||!new URLSearchParams(url.hash.slice(1)).has('token_hash'))throw new Error('Invitation link unavailable');
   link=url.href;
  }
  const rendered=renderOnboarding(brand,String(a.data.full_name||''),'invite',link);
  stage='resend-submit';
  const result=await deliverResend({from:transport.from,name:transport.name,to,subject,text:rendered.text,html:rendered.html,attachments:rendered.attachments,idempotencyKey:'rv182g/invite/'+id},transport.key,fetch,transport.domain);
  if(result.status!=='accepted')invitationFailure('resend-'+result.status,{status:result.httpStatus});
  stage='audit-confirmation';
  const saved=await store.from('rv_brokerage_mail_log').update({status:result.status,provider_id:result.providerId??null}).eq('id',id).eq('brokerage_id',a.data.brokerage_id).select('id').maybeSingle();
  if(saved.error||!saved.data||result.status!=='accepted')throw new Error('Invitation delivery unconfirmed; check brokerage Sent before retrying');return Response.json({status:'accepted',id});
  }catch(error){invitationFailure(stage,error);throw new Error('Invitation delivery unconfirmed; check brokerage Sent before retrying');}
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
