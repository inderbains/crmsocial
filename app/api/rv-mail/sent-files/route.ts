import {actor,db} from '@/lib/rv-mail-server';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
import {readReviewedClosingPacket,base64Bytes,MAX_ATTACHMENTS_BYTES} from '@/supabase/functions/_shared/closing-packet-217.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const closingId=/^closing-(\d{1,2})$/;
const reply=(v:object,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
type Attachment={filename:string;content:string};
function fileResponse(a:Attachment){
 const data=Buffer.from(a.content,'base64');if(data.length>MAX_ATTACHMENTS_BYTES)return reply({error:'Attachment exceeds limit'},413);
 const filename=String(a.filename).replace(/[^A-Za-z0-9._-]/g,'_').slice(0,180)||'attachment';
 return new Response(new Uint8Array(data),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
// Closing mail's reviewed packet is the immutable attachment archive, not a second base64 SQL write.
async function closingFiles(s:ReturnType<typeof db>,user:string,message:string):Promise<Attachment[]>{
 const mail=await s.from('rv_brokerage_mail_log').select('brokerage_id,request_id').eq('id',message).eq('status','accepted').maybeSingle();
 if(mail.error||!mail.data)return [];
 const admin=await s.rpc('rv147_admin',{p_user:user,p_brokerage:mail.data.brokerage_id});
 if(admin.error||admin.data!==true)return [];
 const log=await s.from('closing_deliveries').select('*').eq('brokerage_id',mail.data.brokerage_id).eq('provider_id',message).eq('status','accepted').maybeSingle();
 if(log.error||!log.data||!log.data.payload?.rv217_packet)return [];
 const packet=await readReviewedClosingPacket(s,log.data,mail.data.brokerage_id,log.data.deal_id);
 if(!Array.isArray(packet?.attachments)||packet.attachments.length>24)throw new Error('Invalid reviewed archive');
 return packet.attachments;
}
export async function POST(req:Request){try{
 const u=await actor(req),s=db(),b=await boundedJSON(req,4096);
 const special=closingId.exec(String(b.attachment||''));
 if(typeof b.shared!=='boolean'||!uuid.test(String(b.message||''))||!['list','download'].includes(b.action)||b.action==='download'&&!uuid.test(String(b.attachment||''))&&!(b.shared&&special))return reply({error:'Invalid request'},400);
 const args={p_user:u.id,p_message:b.message,p_shared:b.shared};
 if(b.action==='list'){
  const r=await s.rpc('rv182n_sent_file_list',args);if(r.error)return reply({error:'Attachment history unavailable'},503);
  if(r.data?.length||!b.shared)return reply({attachments:r.data||[]});
  const files=await closingFiles(s,u.id,b.message);
  return reply({attachments:files.map((a,i)=>({id:'closing-'+i,filename:a.filename,size:base64Bytes(a.content)}))});
 }
 if(b.shared&&special){const files=await closingFiles(s,u.id,b.message),a=files[Number(special[1])];if(!a)return reply({error:'Attachment unavailable'},404);return fileResponse(a);}
 const r=await s.rpc('rv182n_sent_file_download',{...args,p_file:b.attachment});if(r.error||!r.data?.length)return reply({error:'Attachment unavailable'},404);
 return fileResponse(r.data[0]);
 }catch{return reply({error:'Attachment request unavailable'},400);}}
