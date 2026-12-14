import {createHmac,timingSafeEqual} from 'node:crypto';
import {db} from '@/lib/rv-mail-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// Only literal addresses at our verified domain; no display-name parsing, aliases, or inferred BCC.
function addresses(v:unknown):string[]{return Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string').map(x=>x.trim().toLowerCase()).filter(x=>/^[a-z0-9]+([._-][a-z0-9]+)*@realvolt\.ca$/.test(x)&&x.length<=76))]:[];}
function clean(v:unknown,max:number,fallback=''){return (typeof v==='string'?v:fallback).replace(/\u0000/g,'').slice(0,max);}
export async function POST(req:Request){try{
 if(process.env.RV_RESEND_INBOUND_ENABLED!=='true')return new Response('Inbound disabled',{status:503});
 const secret=process.env.RV_RESEND_WEBHOOK_SECRET||'',key=process.env.RV_RESEND_MANAGEMENT_API_KEY||'';
 if(!secret.startsWith('whsec_')||!key.startsWith('re_'))return new Response('Configuration missing',{status:503});
 const raw=await req.text();if(Buffer.byteLength(raw)>500000)return new Response('Too large',{status:413});
 const id=req.headers.get('svix-id')||'',ts=req.headers.get('svix-timestamp')||'',sig=req.headers.get('svix-signature')||'';
 if(!id||!/^\d+$/.test(ts)||Math.abs(Date.now()/1000-Number(ts))>300)return new Response('Unauthorized',{status:401});
 const signingKey=Buffer.from(secret.slice(6),'base64');if(signingKey.length<16)return new Response('Configuration missing',{status:503});
 const expected=createHmac('sha256',signingKey).update(`${id}.${ts}.${raw}`).digest();
 if(!sig.split(' ').some(v=>{if(!v.startsWith('v1,'))return false;const actual=Buffer.from(v.slice(3),'base64');return actual.length===expected.length&&timingSafeEqual(actual,expected);}))return new Response('Unauthorized',{status:401});
 const event=JSON.parse(raw);if(event.type!=='email.received')return new Response('Ignored');
 const eid=String(event.data?.email_id||'');if(!uuid.test(eid))return new Response('Invalid email id',{status:400});
 const intended=addresses(event.data?.to);if(!intended.length)return new Response('No supported explicit recipient');if(intended.length>100)return new Response('Recipient limit',{status:413});
 const result=await fetch('https://api.resend.com/emails/receiving/'+eid,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!result.ok)return new Response('Retrieval unavailable',{status:503});
 const email=await result.json();if(email.id!==eid)return new Response('Message mismatch',{status:400});
 const recipients=intended.filter(x=>addresses(email.to).includes(x));if(!recipients.length)return new Response('Recipient mismatch',{status:400});
 const saved=await db().rpc('rv182j_receive',{p_provider:eid,p_recipients:recipients,p_sender:clean(email.from,500,'Unknown sender'),p_subject:clean(email.subject,500,'(No subject)'),p_body:clean(email.text,100000,'[HTML-only message: plain text not available]'),p_attachments:Math.min(1000,Array.isArray(email.attachments)?email.attachments.length:0)});
 if(saved.error)return new Response('Storage unavailable',{status:503});return new Response('OK');
 }catch{return new Response('Inbound processing unavailable',{status:503});}}
