import {createClient} from 'npm:@supabase/supabase-js@2';
import {openToken,readKey} from './token-crypto.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const origin=new URL(Deno.env.get('APP_URL')!).origin;
const version=Deno.env.get('META_GRAPH_VERSION')||'';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
const bucket='rv162-publish';
class GraphError extends Error { constructor(public code:number,public subcode:number){super(`Meta rejected request (code ${code}, subcode ${subcode})`)} }
async function graph(path:string,token:string,body?:FormData|URLSearchParams){
 const res=await fetch(`https://graph.facebook.com/${version}/${path}`,{method:body?'POST':'GET',body,headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(25000)});
 const r=await res.json();if(r.error && res.status<500)throw new GraphError(Number(r.error.code)||0,Number(r.error.error_subcode)||0);if(!res.ok||r.error)throw Error('Provider response uncertain');return r;
}
function checked<T>(r:{data:T;error:unknown}):T{if(r.error)throw Error('Database operation failed');return r.data;}
async function digest(image:Uint8Array,caption:string){const c=new TextEncoder().encode(caption);const all=new Uint8Array(image.length+1+c.length);all.set(image);all.set(c,image.length+1);return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',all)),b=>b.toString(16).padStart(2,'0')).join('');}
async function publishFor(user:{id:string},b:any){
  const inactive=checked(await db.from('office_agents').select('user_id').eq('user_id',user.id).eq('status','Inactive').limit(1));if(inactive?.length)return json({error:'Inactive account'},403);
  const image=Uint8Array.from(atob(b.image.slice(23)),c=>c.charCodeAt(0));if(image.length<4||image.length>5242880||image[0]!==255||image[1]!==216)return json({error:'JPEG required (max 5 MB)'},400);
  const asset=checked(await db.from('rv_meta_assets').select('id,connection_id,asset_type,meta_asset_id,asset_name,status,extra').eq('id',b.asset_ids[0]).maybeSingle());
  if(!asset||asset.status!=='available'||!['facebook_page','instagram_account'].includes(asset.asset_type)||!/^\d+$/.test(asset.meta_asset_id))return json({error:'Unavailable account'},403);
  const connection=checked(await db.from('rv_meta_connections').select('id,granted_scopes').eq('id',asset.connection_id).eq('owner_user_id',user.id).eq('connection_scope','agent').eq('connection_status','connected').maybeSingle());if(!connection)return json({error:'Unavailable account'},403);
  const scopes=asset.asset_type==='facebook_page'?['pages_manage_posts','pages_read_engagement']:['instagram_basic','instagram_content_publish','pages_read_engagement'];if(!scopes.every(s=>connection.granted_scopes.includes(s)))return json({error:'Publishing permission not granted'},403);
  const key=await readKey(Deno.env.get('RV_META_TOKEN_KEY')||'');
  const pageId=asset.asset_type==='facebook_page'?asset.meta_asset_id:asset.extra?.facebook_page_id;
  if(!/^\d+$/.test(pageId||''))return json({error:'Linked Page unavailable'},403);
  const page=checked(await db.from('rv_meta_assets').select('id').eq('connection_id',connection.id).eq('asset_type','facebook_page').eq('meta_asset_id',pageId).eq('status','available').maybeSingle());if(!page)return json({error:'Linked Page unavailable'},403);
  const pageSecret=checked(await db.from('rv_meta_page_tokens').select('page_access_token').eq('asset_id',page.id).maybeSingle());if(!pageSecret)return json({error:'Reconnect Meta to refresh Page access'},403);
  const token=await openToken(key,pageSecret.page_access_token,`page:${connection.id}:${pageId}`);
  const hash=await digest(image,b.caption);
  if(b.publish_mode==='schedule'){
   const when=new Date(b.schedule_at);const delta=when.getTime()-Date.now();
   if(typeof b.schedule_at!=='string'||!Number.isFinite(delta)||delta<60000||delta>366*86400000)return json({error:'Choose a future time at least one minute away, within one year.'},400);
   const q=await db.from('rv_meta_schedule').insert({owner_user_id:user.id,asset_id:asset.id,asset_name:asset.asset_name,asset_type:asset.asset_type,scheduled_at:when.toISOString(),caption:b.caption,image:b.image,content_hash:hash}).select('id').single();
   if(q.error)return json({error:q.error.code==='23505'?'This content is already scheduled for this account.':'Schedule could not be saved.'},409);
   return json({status:'scheduled',id:q.data.id});
  }
  const inserted=await db.from('rv_meta_publish_history').insert({owner_user_id:user.id,asset_type:asset.asset_type,meta_asset_id:asset.meta_asset_id,asset_name:asset.asset_name,content_hash:hash,caption:b.caption}).select('id').single();
  if(inserted.error){if(inserted.error.code==='23505'){const existing=checked(await db.from('rv_meta_publish_history').select('status,provider_id,detail').eq('owner_user_id',user.id).eq('asset_type',asset.asset_type).eq('meta_asset_id',asset.meta_asset_id).eq('content_hash',hash).single());return json({duplicate:true,...existing});}throw Error('Cannot reserve publishing history');}
  const id=inserted.data.id;let path='';let attempted=false;let status='failed',detail='',provider_id:string|null=null;
  try{
   if(asset.asset_type==='facebook_page'){
    const form=new FormData();form.set('source',new Blob([image],{type:'image/jpeg'}),'realvolt.jpg');form.set('message',b.caption);form.set('published','true');attempted=true;
    const r=await graph(`${asset.meta_asset_id}/photos`,token,form);provider_id=String(r.post_id||r.id||'');
   }else{
    path=`${user.id}/${id}.jpg`;checked(await db.storage.from(bucket).upload(path,image,{contentType:'image/jpeg',upsert:false}));
    const signed=checked(await db.storage.from(bucket).createSignedUrl(path,1800));
    const container=await graph(`${asset.meta_asset_id}/media`,token,new URLSearchParams({image_url:signed.signedUrl,caption:b.caption}));
    if(!/^\d+$/.test(container.id||''))throw Error('No media container returned');
    let ready=false;for(let i=0;i<8;i++){const s=await graph(`${container.id}?fields=status_code`,token);if(s.status_code==='FINISHED'){ready=true;break;}if(['ERROR','EXPIRED'].includes(s.status_code))break;await new Promise(r=>setTimeout(r,1500));}
    if(!ready)throw Error('Instagram media not ready; no post submitted');attempted=true;
    const r=await graph(`${asset.meta_asset_id}/media_publish`,token,new URLSearchParams({creation_id:container.id}));provider_id=String(r.id||'');
   }
   if(!provider_id)throw Error('No provider receipt returned');status='published';
  }catch(e){status=attempted?'uncertain':'failed';detail=e instanceof GraphError?e.message:status==='uncertain'?'Check Meta before attempting another post.':'Media preparation failed; no confirmed publication.';}
  finally{if(path)await db.storage.from(bucket).remove([path]);}
  const saved=await db.from('rv_meta_publish_history').update({status,provider_id,detail}).eq('id',id).eq('owner_user_id',user.id);
  if(saved.error)return json({status:'uncertain',detail:'History update failed. Check Meta before retrying.'});
  return json({status,provider_id,detail});
}
async function runWorker(){
 if(!/^v\d+\.0$/.test(version))return json({error:'Configure Meta Graph version'},503);
 try{
  const jobs=checked(await db.rpc('rv162b_claim_schedule'))||[];
  for(const job of jobs){
   let status='uncertain',detail='Check Meta before retrying.',provider_id:string|null=null;
   try{
    const a=await db.auth.admin.getUserById(job.owner_user_id);const u=a.data.user;
    if(a.error||!u||!u.email_confirmed_at||(u.banned_until&&new Date(u.banned_until)>new Date())){status='failed';detail='Account unavailable.';}
    else{const response=await publishFor(u,{asset_ids:[job.asset_id],image:job.image,caption:job.caption});const r=await response.json();status=['published','failed','uncertain'].includes(r.status)?r.status:r.status==='pending'?'uncertain':'failed';detail=r.detail||r.error||'';provider_id=r.provider_id||null;}
   }catch{/* uncertain; never automatically retry */}
   checked(await db.from('rv_meta_schedule').update({status,detail,provider_id,image:null,finished_at:new Date().toISOString()}).eq('id',job.id).eq('status','publishing'));
  }
  return json({processed:jobs.length});
 }catch{return json({error:'Worker failed'},500);}
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method==='POST'&&req.headers.get('x-rv-scheduler')){
  const secret=Deno.env.get('RV_META_SCHEDULER_SECRET');if(!secret||secret.length<32||req.headers.get('x-rv-scheduler')!==secret)return json({error:'Forbidden'},403);
  return runWorker();
 }
 if(req.method!=='POST'||req.headers.get('origin')!==origin)return json({error:'Request not allowed'},403);
 try{
  if(!/^v\d+\.0$/.test(version))return json({error:'Configure Meta Graph version'},503);
  const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return json({error:'Login required'},401);
  const {data,error}=await db.auth.getUser(jwt);const user=data.user;if(error||!user||!user.email_confirmed_at||(user.banned_until&&new Date(user.banned_until)>new Date()))return json({error:'Active account required'},403);
  const declared=Number(req.headers.get('content-length')||0);if(declared>7_200_000)return json({error:'Image too large'},413);
  const raw=await req.text();if(raw.length>7_200_000)return json({error:'Image too large'},413);
  const b=JSON.parse(raw);if(b.confirm!==true||typeof b.caption!=='string'||b.caption.length>2200||!Array.isArray(b.asset_ids)||b.asset_ids.length!==1||!b.asset_ids.every((x:unknown)=>typeof x==='string'&&/^[0-9a-f-]{36}$/i.test(x))||typeof b.image!=='string'||!b.image.startsWith('data:image/jpeg;base64,'))return json({error:'Invalid publishing request'},400);
  if(b.publish_mode==='schedule'){const delta=typeof b.schedule_at==='string'?Date.parse(b.schedule_at)-Date.now():NaN;if(!Number.isFinite(delta)||delta<60000||delta>366*86400000)return json({error:'Invalid future time; nothing published.'},400);}
  else if(b.publish_mode!=='now'||b.schedule_at!==null)return json({error:'Explicit publishing mode required. Refresh RealVolt; nothing published.'},400);
  return await publishFor(user,b);
 }catch{return json({error:'Publishing request could not be completed. Check history before trying again.'},500);}
});
