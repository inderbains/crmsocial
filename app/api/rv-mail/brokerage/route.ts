import {parseComposeFiles,boundedJSON} from '@/lib/rv-mail-files-182n';
import {provisionManaged} from '@/lib/rv-managed-mail-182f';
import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {brokerageSender,sendBrokerage} from '@/lib/rv-brokerage-resend-182g';
export const runtime='nodejs';export const dynamic='force-dynamic';
const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
async function context(req:Request){
 const u=await actor(req),s=db();
 const m=await s.from('brokerage_members').select('brokerage_id').eq('user_id',u.id).eq('role','admin');
 if(m.error||m.data?.length!==1)throw new Error('No single authorized brokerage');
 const id=String(m.data[0].brokerage_id);const check=async()=>{const r=await s.rpc('rv147_admin',{p_user:u.id,p_brokerage:id});if(r.error||r.data!==true)throw new Error('Brokerage access unavailable');};await check();return {u,s,id,check};
}
export async function GET(req:Request){try{const {u,s,id,check}=await context(req);const h=await s.from('rv_brokerage_mail_log').select('id,sender,recipient,subject,body,status,created_at,provider_id').eq('brokerage_id',id).order('created_at',{ascending:false}).limit(30);if(h.error)return reply({error:'Shared mailbox storage unavailable'},503);let connection=null;try{const sender=await brokerageSender(u.id,id);connection={email:sender.email,provider:'resend'};}catch{}const inbox=await s.rpc('rv182j_shared_inbox',{p_user:u.id,p_brokerage:id});if(inbox.error)return reply({error:'Shared Inbox unavailable. Install 182J SQL.'},503);await check();const managed=await s.rpc('rv218_brokerage_profile',{p_user:u.id,p_brokerage:id,p_local:null});return reply({connection,managedAddress:managed.error?null:managed.data,history:h.data,inbox:inbox.data});}catch{return reply({error:'Brokerage access unavailable'},403);}}
export async function POST(req:Request){try{const {u,s,id}=await context(req);const b=await boundedJSON(req,7_200_000);const files=parseComposeFiles(b.attachments);if(files.length&&b.action!=='send')return reply({error:'Unsupported attachments'},400);if(b.action==='provision'){await provisionManaged(u.id,id);return reply({ok:true});}if(b.action==='profile'){
 const local=String(b.local||'').trim().toLowerCase();
 if(!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(local)||local.length<3||local.length>48)throw new Error('Enter a valid short brokerage email address');
 const limit=await s.rpc('rv_mail_connection_attempt',{p_user:u.id});if(limit.error)return reply({error:'Request limit reached'},429);
 const saved=await s.rpc('rv218_brokerage_profile',{p_user:u.id,p_brokerage:id,p_local:local});
 if(saved.error)throw new Error('Address unavailable, reserved or already assigned. Choose a different shared address.');
 return reply({ok:true,managedAddress:saved.data});
 }if(b.action!=='send')return reply({error:'Legacy mailbox connection setup is retired. Use RealVolt Mail.'},410);
const to=String(b.to||'').trim(),subject=String(b.subject||'').trim(),body=String(b.body||''),requestId=String(b.requestId||'');
if(!emailOK(to)||!subject||subject.length>180||/[\r\n]/.test(subject)||!body.trim()||body.length>10000||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))throw new Error('Invalid message');
return reply(await sendBrokerage(u.id,id,String(b.expectedSender||''),to,subject,body,requestId,files));
}catch(e){return reply({error:e instanceof Error?e.message:'Brokerage mail unavailable'},400);}}

