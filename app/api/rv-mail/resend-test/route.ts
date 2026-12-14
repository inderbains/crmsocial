import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {deliverResend,resendSystemIdentity} from '@/lib/rv-resend-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
function allowed(id:string){const configured=process.env.RV_RESEND_PILOT_USER_ID?.trim();return !!configured&&configured===id;}
export async function GET(req:Request){
 try{const u=await actor(req);if(!allowed(u.id))return reply({enabled:false});const {from}=resendSystemIdentity();return reply({enabled:true,from,to:u.email});}catch{return reply({enabled:false});}
}
export async function POST(req:Request){
 let u;try{u=await actor(req);}catch{return reply({error:'Sign in with a verified account'},401);}
 if(!allowed(u.id))return reply({error:'Resend pilot unavailable'},403);
 // Never accept sender, recipient, body, or attachments from the browser.
 const to=u.email?.trim();if(!to||!emailOK(to))return reply({error:'Verified recipient unavailable'},400);
 let identity;try{identity=resendSystemIdentity();}catch{return reply({error:'Resend server configuration incomplete'},503);}
 const subject='RealVolt Resend connection test';
 const text='This is a test email from RealVolt. Your centralized Resend email connection is working. No client documents or information are included.';
 const store=db();
 const reserved=await store.rpc('rv_mail_reserve',{p_user:u.id,p_to:to,p_subject:subject,p_body:text,p_contact:null,p_sender:identity.from});
 if(reserved.error||!reserved.data)return reply({error:'Mail audit or sending limit unavailable. No email sent.'},429);
 const id=String(reserved.data);
 const result=await deliverResend({...identity,to,subject,text,idempotencyKey:`rv182c/test/${id}`},process.env.RESEND_API_KEY!);
 const saved=await store.from('rv_mail_outbox').update({status:result.status}).eq('id',id).eq('user_id',u.id).select('id').maybeSingle();
 if(saved.error||!saved.data)return reply({status:'unknown',id,error:'Audit update failed. Check Resend before sending again.'},502);
 return reply({...result,id});
}
