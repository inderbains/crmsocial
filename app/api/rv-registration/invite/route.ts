import {createClient} from '@supabase/supabase-js';
import {createClerkClient} from '@clerk/nextjs/server';
import {clerkMembershipPilotEnabled} from '@/lib/rv-clerk-production-183';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
import {db,env} from '@/lib/rv-mail-server';
import {deliverResend,resendSystemIdentity} from '@/lib/rv-resend-server';
import {renderRegistrationInvite} from '@/lib/rv-registration-mail-189';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const respond=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function POST(req:Request){
 if(!clerkMembershipPilotEnabled())return respond({error:'Registration pilot is unavailable'},503);
 try{
  const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return respond({error:'Verified platform owner required'},401);
  const client=createClient(env('NEXT_PUBLIC_SUPABASE_URL'),env('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),{global:{headers:{Authorization:'Bearer '+token}},auth:{persistSession:false,autoRefreshToken:false}});
  const verified=await client.rpc('rv_platform_email_verified');
  if(verified.error||verified.data!==true)return respond({error:'Verified platform owner required'},403);
  const body=await boundedJSON(req,1024),id=String(body.id||'');
  if(!uuid.test(id))return respond({error:'Invalid approval'},400);
  const system=resendSystemIdentity(),key=env('CLERK_SECRET_KEY');
  if(system.from!=='notifications@realvolt.ca'||!/^sk_live_[A-Za-z0-9_+/=-]+$/.test(key))return respond({error:'Registration sender is unavailable'},503);
  const store=db();
  const claim=await client.rpc('rv189_claim_registration_invite',{p_id:id});
  if(claim.error||!claim.data||claim.data.id!==id)return respond({error:'Approval unavailable or already attempted'},409);
  const {email,plan}=claim.data;
  let status:'sent'|'failed'|'unknown'='failed',provider:string|null=null;
  try{
   if(typeof email!=='string'||!['agent','brokerage'].includes(plan))throw new Error('Invalid approval');
   const clerk=createClerkClient({secretKey:key});
   const pending=await clerk.invitations.getInvitationList({query:email,status:'pending',limit:100});
   const matches=pending.data.filter(i=>i.emailAddress.toLowerCase()===email.toLowerCase());
   const exact=matches.filter(i=>i.publicMetadata?.rv_registration_189===id&&i.publicMetadata?.rv_registration_plan===plan);
   // Do not replace or reuse a brokerage-agent invitation or someone else's platform approval.
   if(matches.length>1||(matches.length===1&&exact.length!==1))throw new Error('Conflicting invitation');
   status='unknown';
   const issued=exact[0]||await clerk.invitations.createInvitation({emailAddress:email,redirectUrl:'https://realvolt.ca/register/?plan='+plan+'&registration=1',notify:false,ignoreExisting:false,expiresInDays:14,publicMetadata:{rv_registration_189:id,rv_registration_plan:plan}});
   if(!issued.url||issued.emailAddress.toLowerCase()!==email.toLowerCase())throw new Error('Invitation unavailable');
   const url=new URL(issued.url);
   if(url.origin!=='https://clerk.realvolt.ca'||url.username||url.password||url.pathname!=='/v1/tickets/accept'||!url.searchParams.get('ticket'))throw new Error('Unexpected invitation destination');
   const rendered=renderRegistrationInvite(plan,url.href);
   const result=await deliverResend({...system,to:email,...rendered,idempotencyKey:'rv189/registration/'+id},env('RESEND_API_KEY'));
   status=result.status==='accepted'?'sent':result.status;provider=result.providerId||null;
  }catch{/* Do not disclose or log email tickets, provider errors, or credentials. */}
  const finished=await store.rpc('rv189_finish_registration_invite',{p_id:id,p_status:status,p_provider:provider});
  if(finished.error||finished.data!==true||status!=='sent')return respond({error:'Delivery not confirmed. Review Clerk and Resend before retrying.'},502);
  return respond({status:'sent'});
 }catch{return respond({error:'Registration invitation unavailable'},503);}
}
