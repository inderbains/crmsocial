import {actor,db} from '@/lib/rv-mail-server';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
export const runtime='nodejs';export const dynamic='force-dynamic';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const reply=(v:object,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){try{
 const u=await actor(req),s=db(),b=await boundedJSON(req,4096);
 if(typeof b.shared!=='boolean'||!uuid.test(String(b.message||''))||!['list','download'].includes(b.action)||b.action==='download'&&!uuid.test(String(b.attachment||'')))return reply({error:'Invalid request'},400);
 const args={p_user:u.id,p_message:b.message,p_shared:b.shared};
 if(b.action==='list'){const r=await s.rpc('rv182n_sent_file_list',args);if(r.error)return reply({error:'Attachment history unavailable'},503);return reply({attachments:r.data||[]});}
 const r=await s.rpc('rv182n_sent_file_download',{...args,p_file:b.attachment});if(r.error||!r.data?.length)return reply({error:'Attachment unavailable'},404);
 const a=r.data[0];const data=Buffer.from(a.content,'base64');if(data.length>10*1024*1024)return reply({error:'Attachment exceeds limit'},413);
 const filename=String(a.filename).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,180)||'attachment';
 return new Response(new Uint8Array(data),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return reply({error:'Attachment request unavailable'},400);}}
