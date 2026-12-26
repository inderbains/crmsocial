import {parseComposeFiles,boundedJSON} from '@/lib/rv-mail-files-182n';
import {provisionManaged} from '@/lib/rv-managed-mail-182f';
import {actor,db,emailOK} from '@/lib/rv-mail-server';
import {brokerageSender,sendBrokerage} from '@/lib/rv-brokerage-resend-182g';
export const runtime='nodejs';export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const draftsTable='rv237_brokerage_drafts';
const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
async function context(req:Request){
 const u=await actor(req),s=db();
 const m=await s.from('brokerage_members').select('brokerage_id').eq('user_id',u.id).eq('role','admin');
 if(m.error||m.data?.length!==1)throw new Error('No single authorized brokerage');
 const id=String(m.data[0].brokerage_id);const check=async()=>{const r=await s.rpc('rv147_admin',{p_user:u.id,p_brokerage:id});if(r.error||r.data!==true)throw new Error('Brokerage access unavailable');};await check();return {u,s,id,check};
}
export async function GET(req:Request){try{const {u,s,id,check}=await context(req);
 if(new URL(req.url).searchParams.get('view')==='notifications'){
  const q=await s.rpc('rv242_office_mail',{p_user:u.id,p_brokerage:id,p_message:null});
  if(q.error||!q.data)return reply({error:'Office mail notifications unavailable'},503);
  await check();return reply(q.data);
 }
 const h=await s.from('rv_brokerage_mail_log').select('id,sender,recipient,subject,body,status,created_at,provider_id').eq('brokerage_id',id).order('created_at',{ascending:false}).limit(30);if(h.error)return reply({error:'Shared mailbox storage unavailable'},503);let connection=null;try{const sender=await brokerageSender(u.id,id);connection={email:sender.email,provider:'resend'};}catch{}const inbox=await s.rpc('rv182j_shared_inbox',{p_user:u.id,p_brokerage:id});if(inbox.error)return reply({error:'Shared Inbox unavailable. Install 182J SQL.'},503);await check();const managed=await s.rpc('rv218_brokerage_profile',{p_user:u.id,p_brokerage:id,p_local:null});const custom=await s.from('rv182k_custom_senders').select('email,status,enabled').eq('brokerage_id',id).maybeSingle();const drafts=await s.from(draftsTable).select('id,recipient,subject,body,updated_at').eq('brokerage_id',id).order('updated_at',{ascending:false}).limit(100);await check();return reply({connection,customAddress:custom.error?null:custom.data,managedAddress:managed.error?null:managed.data,history:h.data,inbox:inbox.data,drafts:drafts.data||[],draftsAvailable:!drafts.error});}catch{return reply({error:'Brokerage access unavailable'},403);}}
export async function POST(req:Request){try{const {u,s,id,check}=await context(req);const b=await boundedJSON(req,7_200_000);const files=parseComposeFiles(b.attachments);if(files.length&&b.action!=='send')return reply({error:'Unsupported attachments'},400);if(b.action==='read'){
 const message=String(b.id||'');if(!uuid.test(message))return reply({error:'Invalid message'},400);
 const q=await s.rpc('rv242_office_mail',{p_user:u.id,p_brokerage:id,p_message:message});
 if(q.error||!q.data)return reply({error:'Message unavailable'},404);
 await check();return reply(q.data);
 }if(b.action==='draft'||b.action==='deleteDraft'){
 const draftId=String(b.id||''),version=String(b.updatedAt||'');
 if(draftId&&(!uuid.test(draftId)||!version||!Number.isFinite(Date.parse(version))))return reply({error:'Invalid draft'},400);
 if(b.action==='deleteDraft'&&!draftId)return reply({error:'Invalid draft'},400);
 const recipient=String(b.recipient||''),subject=String(b.subject||''),body=String(b.body||'');
 if(recipient.length>254||subject.length>180||body.length>10000)return reply({error:'Draft too long'},400);
 if(!draftId){const count=await s.from(draftsTable).select('id',{count:'exact',head:true}).eq('brokerage_id',id);if(count.error)return reply({error:'Draft storage unavailable'},503);if((count.count??0)>=100)return reply({error:'Office draft limit reached'},429);}
 await check();
 if(b.action==='deleteDraft'){
  const q=await s.from(draftsTable).delete().eq('brokerage_id',id).eq('id',draftId).eq('updated_at',version).select('id').maybeSingle();
  if(q.error||!q.data)return reply({error:'Draft changed or is unavailable. Refresh Drafts.'},409);
  return reply({ok:true});
 }
 const data={recipient,subject,body,updated_at:new Date().toISOString()};
 const q=draftId?await s.from(draftsTable).update(data).eq('brokerage_id',id).eq('id',draftId).eq('updated_at',version).select('id,updated_at').maybeSingle():await s.from(draftsTable).insert({...data,brokerage_id:id}).select('id,updated_at').single();
 if(q.error||!q.data)return reply({error:'Draft could not be saved. Refresh Drafts.'},409);
 return reply(q.data);
 }if(b.action==='provision'){await provisionManaged(u.id,id);return reply({ok:true});}if(b.action==='profile'){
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




