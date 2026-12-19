import {actor,db} from '@/lib/rv-mail-server';
import {personalSender,provisionManaged} from '@/lib/rv-managed-mail-182f';
import {managedOutboundLive,personalOutboundIdentity} from '@/lib/rv-outbound-182l';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(v:object,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export async function GET(req:Request){try{
 const u=await actor(req),s=db();const sender=await personalSender(u.id);
 const params=new URL(req.url).searchParams;
 // Metadata-only notification feed; the same identity and owner constraints as Inbox.
 if(params.get('view')==='notifications'){
  const q=await s.from('rv182f_inbox').select('id,sender,subject,received_at',{count:'exact'})
   .eq('user_id',u.id).eq('identity_id',sender.id).eq('trashed',false).is('read_at',null)
   .order('received_at',{ascending:false}).order('id',{ascending:false}).limit(100);
  if(q.error)return reply({error:'Mail notifications unavailable'},503);
  return reply({items:q.data||[],count:q.count??q.data?.length??0});
 }
 const message=params.get('message');
 if(message!==null){
  if(!uuid.test(message))return reply({error:'Invalid message'},400);
  const q=await s.from('rv182f_inbox').select('id,recipient,sender,subject,body,attachment_count,received_at,read_at,trashed')
   .eq('user_id',u.id).eq('identity_id',sender.id).eq('trashed',false).eq('id',message).maybeSingle();
  if(q.error||!q.data)return reply({error:'Message unavailable'},404);
  return reply({message:q.data});
 }
 const [inbox,sent,drafts,scheduled]=await Promise.all([
 s.from('rv182f_inbox').select('id,recipient,sender,subject,body,attachment_count,received_at,read_at,trashed').eq('user_id',u.id).eq('identity_id',sender.id).order('received_at',{ascending:false}).limit(100),
 s.from('rv_mail_outbox').select('id,recipient,sender,subject,body,created_at,status,contact_id,provider_id').eq('user_id',u.id).order('created_at',{ascending:false}).limit(100),
 s.from('rv182f_drafts').select('id,recipient,subject,body,updated_at').eq('user_id',u.id).order('updated_at',{ascending:false}).limit(100),
 s.from('rv_mail_schedule').select('id,recipient,subject,status,due_at,contact_id').eq('user_id',u.id).order('due_at',{ascending:false}).limit(100)]);
 if(inbox.error||sent.error||drafts.error||scheduled.error)return reply({error:'Mailbox storage unavailable. Install 182F SQL.'},503);
 let outgoing=sender, senderUnavailable=false;
 try{outgoing=await personalOutboundIdentity(u.id);}catch{senderUnavailable=true;}
 return reply({sender:outgoing,baseSender:sender,senderUnavailable,testOnly:!managedOutboundLive(),inbox:inbox.data,sent:sent.data,drafts:drafts.data,scheduled:scheduled.data});
 }catch{return reply({error:'Managed mailbox unavailable for this account'},403);}}
export async function POST(req:Request){try{
 const u=await actor(req),s=db();const raw=await req.text();if(raw.length>40000)return reply({error:'Request too large'},413);const b=JSON.parse(raw);
 if(b.action==='provision'){await provisionManaged(u.id);return reply({ok:true});}
 const sender=await personalSender(u.id);
 if(b.action==='draft'){
 const recipient=String(b.recipient||''),subject=String(b.subject||''),body=String(b.body||'');if(recipient.length>254||subject.length>180||body.length>10000)return reply({error:'Draft too long'},400);
 if(b.id&&!uuid.test(b.id))return reply({error:'Invalid draft'},400);
 if(!b.id){const count=await s.from('rv182f_drafts').select('id',{count:'exact',head:true}).eq('user_id',u.id);if(count.error||(count.count??0)>=100)return reply({error:'Draft limit reached'},429);}
 const data={recipient,subject,body,updated_at:new Date().toISOString()};
 const q=b.id?await s.from('rv182f_drafts').update(data).eq('user_id',u.id).eq('id',b.id).select('id').maybeSingle():await s.from('rv182f_drafts').insert({...data,user_id:u.id}).select('id').single();
 if(q.error||!q.data)return reply({error:'Draft unavailable'},404);return reply({id:q.data.id});}
 if(!uuid.test(String(b.id||'')))return reply({error:'Invalid message'},400);
 if(b.action==='deleteDraft'){const q=await s.from('rv182f_drafts').delete().eq('user_id',u.id).eq('id',b.id).select('id').maybeSingle();return q.error||!q.data?reply({error:'Draft unavailable'},404):reply({ok:true});}
 if(!['read','trash','restore'].includes(b.action))return reply({error:'Unsupported mailbox action'},400);
 const patch=b.action==='read'?{read_at:new Date().toISOString()}:{trashed:b.action==='trash'};
 const q=await s.from('rv182f_inbox').update(patch).eq('user_id',u.id).eq('identity_id',sender.id).eq('id',b.id).select('id').maybeSingle();return q.error||!q.data?reply({error:'Message unavailable'},404):reply({ok:true});
 }catch{return reply({error:'Mailbox request unavailable'},400);}}
