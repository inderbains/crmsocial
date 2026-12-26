import {createHmac,timingSafeEqual} from 'node:crypto';
import {db} from '@/lib/rv-mail-server';
import {receivingRecords,approveReceiving} from '@/lib/rv-receiving-settings-182n';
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
 const event=JSON.parse(raw);
 if(['email.bounced','email.failed','email.suppressed'].includes(event.type)){
  const provider=String(event.data?.email_id||''),recipients:string[]=Array.isArray(event.data?.to)?[...new Set<string>(event.data.to.filter((v:unknown):v is string=>typeof v==='string').map((v:string)=>v.trim().toLowerCase()).filter((v:string)=>v.length<=254&&/^[^\s@]+@[^\s@]+$/.test(v)))]:[];
  if(!uuid.test(provider)||!recipients.length||recipients.length>20)return new Response('Invalid delivery event',{status:400});
  const r=await db().rpc('rv241_record_delivery_failure',{p_provider:provider,p_recipients:recipients,p_kind:event.type.slice(6)});
  if(r.error||r.data==='ambiguous')return new Response('Delivery registry unavailable',{status:503});
  // Provider callbacks can arrive before the outgoing message ID has been stored.
  // Retry recent unmatched events, but ignore unrelated platform messages eventually.
  if(r.data==='not_found'&&Date.now()-Date.parse(event.created_at||'')<600000)return new Response('Waiting for outbound record',{status:503});
  return new Response('OK');
 }
 if(event.type!=='email.received')return new Response('Ignored');
 const eid=String(event.data?.email_id||'');if(!uuid.test(eid))return new Response('Invalid email id',{status:400});
 const intended=addresses(event.data?.to);if(!intended.length)return new Response('No supported explicit recipient');if(intended.length>20)return new Response('Recipient limit',{status:413});
 const result=await fetch('https://api.resend.com/emails/receiving/'+eid,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!result.ok)return new Response('Retrieval unavailable',{status:503});
 const email=await result.json();if(email.id!==eid)return new Response('Message mismatch',{status:400});
 const recipients=intended.filter(x=>addresses(email.to).includes(x));if(!recipients.length)return new Response('Recipient mismatch',{status:400});
 const store=db(),base=recipients.filter(x=>x.endsWith('@realvolt.ca')),custom=recipients.filter(x=>!x.endsWith('@realvolt.ca'));
 const message={p_provider:eid,p_sender:clean(email.from,500,'Unknown sender'),p_subject:clean(email.subject,500,'(No subject)'),p_body:clean(email.text,100000,'[HTML-only message: plain text not available]'),p_attachments:Math.min(1000,Array.isArray(email.attachments)?email.attachments.length:0)};
 // Preserve delivery to managed addresses even when custom receiving is pending.
 // The receive RPC deduplicates by mailbox identity and provider message ID on retries.
 async function save(p_recipients:string[],p_custom:string[]){
  const saved=await store.rpc('rv182n_receive',{...message,p_recipients,p_custom});
  if(saved.error)throw new Error('Storage unavailable');
 }
 if(base.length){try{await save(base,[]);}catch{console.warn('[rv-mail/inbound] managed storage unavailable');return new Response('Storage unavailable',{status:503});}}
 if(!custom.length)return new Response('OK');
 let retry=false;const approved:string[]=[];
 // Pending approval is a reason to retry, not a reason to discard the recipients
 // that are already verified. Never include unapproved addresses in the save RPC.
 try{
  let pending=await store.rpc('rv182n_pending_receive',{p_addresses:custom});
  if(!pending.error&&pending.data===true){
   const targets=await store.rpc('rv241_pending_incoming_domains',{p_addresses:custom});
   if(!targets.error){
    for(const row of targets.data||[]){
     const d={brokerage_id:row.brokerage_id||row.approver,domain:row.domain,ownership_token:row.ownership_token,provider_id:row.provider_id,state:row.state};
     try{
      const status=await receivingRecords(d);
      if(status.prepared&&!status.approved&&status.inboundConfigured&&status.dns?.state==='matched'&&status.records.length)await approveReceiving(row.approver,row.brokerage_id,d);
     }catch{console.warn('[rv-mail/inbound] automatic receiving verification pending');}
    }
    if(targets.data?.length)pending=await store.rpc('rv182n_pending_receive',{p_addresses:custom});
   }
  }
  if(pending.error||pending.data===true){retry=true;console.warn('[rv-mail/inbound] custom receiving approval pending or unavailable');}
  const q=await store.rpc('rv182n_custom_receive_candidates',{p_addresses:custom});
  if(q.error){console.warn('[rv-mail/inbound] domain registry unavailable');return new Response('Domain registry unavailable',{status:503});}
  // Verify once per exact domain/provider/ownership tuple, not once per recipient.
  const checks=new Map<string,Promise<void>>();
  for(const d of q.data||[]){
   if(!custom.includes(d.email))continue;
   const k=JSON.stringify([d.domain,d.provider_id,d.ownership_token]);
   if(!checks.has(k))checks.set(k,verifiedDomain({brokerage_id:d.owner_id,domain:d.domain,ownership_token:d.ownership_token,provider_id:d.provider_id,state:'verified'},true));
   try{await checks.get(k);approved.push(d.email);}catch{retry=true;console.warn('[rv-mail/inbound] custom domain receiving verification unavailable');}
  }
  if(approved.length)await save([], [...new Set(approved)]);
 }catch{console.warn('[rv-mail/inbound] custom storage unavailable');return new Response('Custom receiving unavailable',{status:503});}
 if(retry)return new Response('Receiving approval or verification pending',{status:503});
 if(!base.length&&!approved.length)return new Response('No assigned recipient');
 return new Response('OK');
 }catch{console.warn('[rv-mail/inbound] processing unavailable');return new Response('Inbound processing unavailable',{status:503});}}


