import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {provisionManaged} from '@/lib/rv-managed-mail-182f';
import {personalOutbound} from '@/lib/rv-outbound-182l';
import {deliverResend} from '@/lib/rv-resend-server';
import {automaticCrmEmailLive,renderAutoEmail,sampleContact} from '@/lib/rv-crm-auto-email';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(data:object,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req:Request){
 try{const u=await actor(req);return reply({to:u.email,live:automaticCrmEmailLive()});}catch{return reply({error:'Sign in with a verified account'},401);}
}
export async function POST(req:Request){
 let u;try{u=await actor(req);}catch{return reply({error:'Sign in with a verified account'},401);}
 try{
  const to=u.email?.trim();if(!to||!emailOK(to))throw new Error('Verified email unavailable');
  const input=await boundedJSON(req,24000);
  // Test is always to the verified account; no recipient or contact ID is accepted.
  if(Object.keys(input).some(key=>!['subject','body'].includes(key)))throw new Error('Only sample subject and body are permitted');
  const {subject,body}=renderAutoEmail({subject:input.subject??'RealVolt CRM email test',body:input.body??'Your RealVolt managed CRM mailbox is working. This is a test message.'},sampleContact);
  await provisionManaged(u.id);
  const {identity,key,domain}=await personalOutbound(u.id);
  const testSubject=('[TEST] '+subject).slice(0,180);
  const testBody='RealVolt CRM automation test — sample data only.\n\n'+body;
  const store=db();
  const reserve=await store.rpc('rv_mail_reserve',{p_user:u.id,p_to:to,p_subject:testSubject,p_body:testBody,p_contact:null,p_sender:identity.email});
  if(reserve.error||!reserve.data)throw new Error('Mail sending limit or audit unavailable. No email sent.');
  const id=String(reserve.data);
  const result=await deliverResend({from:identity.email,name:identity.display_name,to,subject:testSubject,text:testBody,idempotencyKey:'rv227/test/'+id},key,fetch,domain);
  const saved=await store.from('rv_mail_outbox').update({status:result.status,provider_id:result.providerId??null}).eq('id',id).eq('user_id',u.id).select('id').maybeSingle();
  if(saved.error||!saved.data)return reply({status:'unknown',error:'Delivery audit uncertain. Check Sent before retrying.'},502);
  return reply({status:result.status,to,id});
 }catch(e){return reply({error:e instanceof Error?e.message:'Test email unavailable'},400);}
}
