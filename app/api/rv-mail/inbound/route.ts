import {createHmac,timingSafeEqual} from 'node:crypto';
import {db} from '@/lib/rv-mail-server';
import {personalSender} from '@/lib/rv-managed-mail-182f';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export async function POST(req:Request){try{
 if(process.env.RV_RESEND_INBOUND_ENABLED!=='true')return new Response('Inbound disabled',{status:503});
 const secret=process.env.RV_RESEND_WEBHOOK_SECRET||'',key=process.env.RV_RESEND_MANAGEMENT_API_KEY||'';
 if(!secret.startsWith('whsec_')||!key.startsWith('re_'))return new Response('Configuration missing',{status:503});
 const raw=await req.text();if(raw.length>500000)return new Response('Too large',{status:413});
 const id=req.headers.get('svix-id')||'',ts=req.headers.get('svix-timestamp')||'',sig=req.headers.get('svix-signature')||'';
 if(!id||!/^\d+$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300)return new Response('Unauthorized',{status:401});
 const expected=createHmac('sha256',Buffer.from(secret.slice(6),'base64')).update(`${id}.${ts}.${raw}`).digest();
 if(!sig.split(' ').some(v=>{if(!v.startsWith('v1,'))return false;const actual=Buffer.from(v.slice(3),'base64');return actual.length===expected.length&&timingSafeEqual(actual,expected);}))return new Response('Unauthorized',{status:401});
 const event=JSON.parse(raw);if(event.type!=='email.received')return new Response('Ignored');
 const eid=String(event.data?.email_id||'');if(!uuid.test(eid))return new Response('Invalid email id',{status:400});
 const owner=process.env.RV_RESEND_PILOT_USER_ID?.trim()||'';const identity=await personalSender(owner);
 // Only an exact explicit recipient is accepted. Do not route aliases, unknown addresses or BCC-only mail.
 const to=Array.isArray(event.data?.to)?event.data.to:[];if(!to.some((a:unknown)=>typeof a==='string'&&a.trim().toLowerCase()===identity.email))return new Response('Unassigned recipient ignored');
 const result=await fetch('https://api.resend.com/emails/receiving/'+eid+'?html_format=cid',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000),redirect:'error'});if(!result.ok)return new Response('Retrieval unavailable',{status:503});
 const email=await result.json();if(email.id!==eid||!Array.isArray(email.to)||!email.to.some((a:unknown)=>typeof a==='string'&&a.trim().toLowerCase()===identity.email))return new Response('Recipient mismatch',{status:400});
 const body=typeof email.text==='string'?email.text.slice(0,100000):'[HTML-only message: plain text not available]';
 const data={user_id:owner,identity_id:identity.id,provider_id:eid,recipient:identity.email,sender:String(email.from||'Unknown sender').slice(0,500),subject:String(email.subject||'(No subject)').slice(0,500),body,attachment_count:Array.isArray(email.attachments)?email.attachments.length:0};
 const saved=await db().from('rv182f_inbox').upsert(data,{onConflict:'identity_id,provider_id',ignoreDuplicates:true});if(saved.error)return new Response('Storage unavailable',{status:503});return new Response('OK');
 }catch{return new Response('Inbound processing unavailable',{status:503});}}
