import {actor,db,env} from '@/lib/rv-mail-server';
export const runtime='nodejs';export const dynamic='force-dynamic';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const response=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
type Attachment={id:string;filename:string;size:number;download_url:string};
export async function POST(req:Request){try{
 const u=await actor(req),s=db(),raw=await req.text();if(raw.length>4096)return response({error:'Invalid request'},400);
 const b=JSON.parse(raw);if(!uuid.test(String(b.message||''))||typeof b.shared!=='boolean'||!['list','download'].includes(b.action))return response({error:'Invalid request'},400);
 const lookup=()=>s.rpc('rv182m_attachment_message',{p_user:u.id,p_message:b.message,p_shared:b.shared});
 const r=await lookup();if(r.error||!r.data||!uuid.test(String(r.data)))return response({error:'Message unavailable'},404);
 const provider=String(r.data),res=await fetch(`https://api.resend.com/emails/receiving/${provider}/attachments`,{headers:{Authorization:'Bearer '+env('RV_RESEND_MANAGEMENT_API_KEY')},signal:AbortSignal.timeout(15000),redirect:'error',cache:'no-store'});
 if(!res.ok)return response({error:'Attachments no longer available from provider'},503);
 const a=await res.json();if(!Array.isArray(a.data))return response({error:'Attachments unavailable'},503);
 const list=(a.data as Attachment[]).filter(x=>x&&uuid.test(x.id)&&typeof x.filename==='string'&&typeof x.size==='number'&&Number.isFinite(x.size)&&x.size>=0).slice(0,100);
 const fresh=await lookup();if(fresh.error||String(fresh.data)!==provider)return response({error:'Message unavailable'},404);
 if(b.action==='list')return response({attachments:list.map(x=>({id:x.id,filename:x.filename.slice(0,200),size:x.size})),more:a.has_more===true||a.data.length>100});
 const chosen=list.find(x=>x.id===b.attachment);if(!chosen||chosen.size>10*1024*1024||typeof chosen.download_url!=='string')return response({error:'Attachment unavailable or larger than 10 MB'},400);
 const url=new URL(chosen.download_url);if(url.protocol!=='https:'||url.hostname!=='cdn.resend.app'||url.port||url.username||url.password||url.pathname!==`/${provider}/attachments/${chosen.id}`)return response({error:'Unsupported provider download URL'},503);
 const download=await fetch(url,{signal:AbortSignal.timeout(30000),redirect:'error',cache:'no-store'});if(!download.ok||!download.body)return response({error:'Attachment download unavailable'},503);
 const reader=download.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 while(true){const result=await reader.read();if(result.done)break;total+=result.value.length;if(total>10*1024*1024){await reader.cancel();return response({error:'Attachment exceeds 10 MB'},413);}chunks.push(result.value);}
 const content=new Uint8Array(total);let offset=0;for(const chunk of chunks){content.set(chunk,offset);offset+=chunk.length;}
 const verified=await lookup();if(verified.error||String(verified.data)!==provider)return response({error:'Message unavailable'},404);
 const filename=chosen.filename.replace(/[^A-Za-z0-9._-]/g,'_').slice(0,180)||'attachment';
 return new Response(content,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':`attachment; filename="${filename}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return response({error:'Attachment request unavailable'},400);}}
