import {createHmac,timingSafeEqual} from 'node:crypto';
import {db} from '@/lib/rv-mail-server';
import {verifiedDomain} from '@/lib/rv-custom-domain-182k';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// Literal explicit recipients only. Custom addresses require approved receiving, verified ownership and exact identity match.
function addresses(v:unknown):string[]{return Array.isArray(v)?[...new Set(v.filter((x):x is string=>typeof x==='string').map(x=>x.trim().toLowerCase()).filter(x=>/^[a-z0-9]+([._-][a-z0-9]+)*@[a-z0-9.-]+\.[a-z]{2,63}$/.test(x)&&x.length<=254))]:[];}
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
 const intended=addresses(event.data?.to);if(!intended.length)return new Response('No supported explicit recipient');if(intended.length>20)return new Response('Recipient limit',{status:413});
 const result=await fetch('https://api.resend.com/emails/receiving/'+eid,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!result.ok)return new Response('Retrieval unavailable',{status:503});
 const email=await result.json();if(email.id!==eid)return new Response('Message mismatch',{status:400});
 const recipients=intended.filter(x=>addresses(email.to).includes(x));if(!recipients.length)return new Response('Recipient mismatch',{status:400});
 const store=db();const custom=recipients.filter(x=>!x.endsWith('@realvolt.ca'));const approved:string[]=[];
 if(custom.length){const pending=await store.rpc('rv182n_pending_receive',{p_addresses:custom});if(pending.error||pending.data===true)return new Response('Receiving approval pending',{status:503});const q=await store.rpc('rv182n_custom_receive_candidates',{p_addresses:custom});if(q.error)return new Response('Domain registry unavailable',{status:503});
 for(const d of q.data||[]){await verifiedDomain({brokerage_id:d.owner_id,domain:d.domain,ownership_token:d.ownership_token,provider_id:d.provider_id,state:'verified'},true);approved.push(d.email);}}
 if(!recipients.some(x=>x.endsWith('@realvolt.ca'))&&!approved.length)return new Response('No assigned recipient');
 const saved=await store.rpc('rv182n_receive',{p_provider:eid,p_recipients:recipients.filter(x=>x.endsWith('@realvolt.ca')),p_custom:approved,p_sender:clean(email.from,500,'Unknown sender'),p_subject:clean(email.subject,500,'(No subject)'),p_body:clean(email.text,100000,'[HTML-only message: plain text not available]'),p_attachments:Math.min(1000,Array.isArray(email.attachments)?email.attachments.length:0)});
 if(saved.error)return new Response('Storage unavailable',{status:503});return new Response('OK');
 }catch{return new Response('Inbound processing unavailable',{status:503});}}
