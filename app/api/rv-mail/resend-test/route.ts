import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {deliverResend,resendSystemIdentity} from '@/lib/rv-resend-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
function allowed(id:string){const configured=process.env.RV_RESEND_PILOT_USER_ID?.trim();return !!configured&&configured===id;}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function GET(req:Request){
 try{const u=await actor(req);if(!allowed(u.id))return reply({enabled:false});const {from}=resendSystemIdentity();const options=await db().rpc('rv182d_sender_options',{p_user:u.id});return reply({enabled:true,from,to:u.email,identities:options.error?[]:options.data,identityError:!!options.error});}catch{return reply({enabled:false});}
}
export async function POST(req:Request){
 let u;try{u=await actor(req);}catch{return reply({error:'Sign in with a verified account'},401);}
 if(!allowed(u.id))return reply({error:'Resend pilot unavailable'},403);
 let selected:string|null=null;
 if(req.headers.get('content-type')?.includes('application/json')){try{const payload=await req.json();if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).some(k=>k!=='identityId')|| (payload.identityId!==null&&(typeof payload.identityId!=='string'||!uuid.test(payload.identityId))))return reply({error:'Invalid sender selection'},400);selected=payload.identityId;}catch{return reply({error:'Invalid sender selection'},400);}}
 let to=u.email?.trim();if(!to||!emailOK(to))return reply({error:'Verified recipient unavailable'},400);
 let identity;try{identity=resendSystemIdentity();}catch{return reply({error:'Resend server configuration incomplete'},503);}
 const store=db();let id:string;
 const subject=selected?'RealVolt managed sender test':'RealVolt Resend connection test';
 const text=selected?'This is a RealVolt managed sender identity test. No client information is included.':'This is a test email from RealVolt. Your centralized Resend email connection is working. No client documents or information are included.';
 if(selected){
  const reservation=await store.rpc('rv182d_reserve_test',{p_user:u.id,p_identity:selected});
  if(reservation.error||!reservation.data)return reply({error:'Sender unavailable or mail limit reached. No email sent.'},403);
  const data=reservation.data; if(typeof data.id!=='string'||typeof data.from!=='string'||typeof data.name!=='string'||typeof data.to!=='string'||data.to!==to)return reply({error:'Sender reservation mismatch. No email sent.'},409);
  id=data.id;identity={from:data.from,name:data.name};to=data.to;
 }else{
  const reserved=await store.rpc('rv_mail_reserve',{p_user:u.id,p_to:to,p_subject:subject,p_body:text,p_contact:null,p_sender:identity.from});
  if(reserved.error||!reserved.data)return reply({error:'Mail audit or sending limit unavailable. No email sent.'},429);id=String(reserved.data);
 }
 const result=await deliverResend({...identity,to,subject,text,idempotencyKey:`rv182c/test/${id}`},process.env.RESEND_API_KEY!);
 const saved=await store.from('rv_mail_outbox').update({status:result.status}).eq('id',id).eq('user_id',u.id).select('id').maybeSingle();
 if(saved.error||!saved.data)return reply({status:'unknown',id,error:'Audit update failed. Check Resend before sending again.'},502);
 return reply({...result,id});
}
