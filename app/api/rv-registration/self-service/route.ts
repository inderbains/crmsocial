import {createClerkClient} from '@clerk/nextjs/server';
import {clerkMembershipPilotEnabled} from '@/lib/rv-clerk-production-183';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
import {db,env,emailOK} from '@/lib/rv-mail-server';
import {deliverResend,resendSystemIdentity} from '@/lib/rv-resend-server';
import {trialRegistrationProfile} from '@/lib/rv-trial-registration-205';
import {renderRegistrationInvite} from '@/lib/rv-registration-mail-189';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const respond=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(req:Request){
 if(req.headers.get('origin')!=='https://realvolt.ca')return respond({error:'Use the official RealVolt website.'},403);
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return respond({error:'Invalid registration request.'},415);
 if(!clerkMembershipPilotEnabled())return respond({error:'Registration is temporarily unavailable.'},503);
 try{
  const body=await boundedJSON(req,4096),email=typeof body?.email==='string'?body.email.trim().toLowerCase():'',plan=body?.plan,interval=body?.interval;
  const profile=trialRegistrationProfile(body,plan);
  if(!profile||!emailOK(email)||!['agent','brokerage'].includes(plan)||!['month','year'].includes(interval)||body?.acknowledged!==true)return respond({error:'Enter your name, phone, email, membership details and confirm the free-trial terms.'},400);
  const system=resendSystemIdentity(),key=env('CLERK_SECRET_KEY');
  if(system.from!=='notifications@realvolt.ca'||!/^sk_live_[A-Za-z0-9_+/=-]+$/.test(key))return respond({error:'Registration email is temporarily unavailable.'},503);
  const store=db();
  const reserved=await store.rpc('rv205_reserve_registration',{p_email:email,p_plan:plan,p_interval:interval,p_acknowledged:true,p_full_name:profile.fullName,p_phone:profile.phone,p_brokerage_name:profile.brokerageName,p_office_address:profile.officeAddress});
  if(reserved.error||!reserved.data)return respond({error:'Self-service registration is not configured yet. Please try again later.'},503);
  const claim=reserved.data;
  if(claim.state==='closed'||claim.state==='unavailable')return respond({error:'New registrations are temporarily unavailable. Please try again later.'},409);
  if(claim.state==='retry_later')return respond({error:'Please wait before requesting another email.'},429);
  // Generic acknowledgement avoids exposing account existence or previously sent invitations.
  if(claim.state==='existing')return respond({status:'accepted'});
  if(claim.state!=='reserved'||!uuid.test(claim.id)||claim.email!==email||claim.plan!==plan||claim.interval!==interval||typeof claim.full_name!=='string'||!claim.full_name)return respond({error:'Registration is temporarily unavailable.'},503);
  const id=claim.id as string;
  let status:'sent'|'failed'|'unknown'='failed',provider:string|null=null;
  try{
   const clerk=createClerkClient({secretKey:key});
   const pending=await clerk.invitations.getInvitationList({query:email,status:'pending',limit:100});
   const matches=pending.data.filter(i=>i.emailAddress.toLowerCase()===email);
   const exact=matches.filter(i=>i.publicMetadata?.rv_registration_189===id&&i.publicMetadata?.rv_registration_plan===plan&&i.publicMetadata?.rv_self_service_202===true);
   if(matches.length>1||(matches.length===1&&exact.length!==1))throw new Error('Conflicting invitation');
   status='unknown';
   const issued=exact[0]||await clerk.invitations.createInvitation({emailAddress:email,redirectUrl:'https://realvolt.ca/register/?plan='+plan+'&registration=1',notify:false,ignoreExisting:false,expiresInDays:7,publicMetadata:{rv_registration_189:id,rv_registration_plan:plan,rv_self_service_202:true}});
   if(!issued.url||issued.emailAddress.toLowerCase()!==email)throw new Error('Invitation unavailable');
   const url=new URL(issued.url);
   if(url.origin!=='https://clerk.realvolt.ca'||url.username||url.password||url.pathname!=='/v1/tickets/accept'||!url.searchParams.get('ticket'))throw new Error('Unexpected invitation destination');
   const rendered=renderRegistrationInvite(plan,url.href,{name:claim.full_name});
   const result=await deliverResend({...system,to:email,...rendered,idempotencyKey:'rv202/registration/'+id},env('RESEND_API_KEY'));
   status=result.status==='accepted'?'sent':result.status;provider=result.providerId||null;
  }catch{/* Never return or log an invitation ticket, provider credentials or email data. */}
  const finished=await store.rpc('rv202_finish_registration',{p_id:id,p_status:status,p_provider:provider});
  if(finished.error||finished.data!==true||status!=='sent')return respond({error:'Email delivery could not be confirmed. Check your inbox, then try again later.'},502);
  return respond({status:'accepted'});
 }catch{return respond({error:'Registration is temporarily unavailable.'},503);}
}

