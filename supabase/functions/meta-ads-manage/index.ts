import {createClient} from 'npm:@supabase/supabase-js@2';
import {openToken,readKey} from './token-crypto.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const origin=new URL(Deno.env.get('APP_URL')!).origin;
const version=Deno.env.get('META_GRAPH_VERSION')||'';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const numeric=(x:unknown):x is string=>typeof x==='string'&&/^\d{1,30}$/.test(x);
function checked<T>(r:{data:T;error:unknown}):T{if(r.error)throw Error('Database operation failed');return r.data;}
async function graph(path:string,token:string,params:Record<string,string>={},write=false){
 const url=new URL(`https://graph.facebook.com/${version}/${path}`);
 if(!write)url.search=new URLSearchParams(params).toString();
 const r=await fetch(url,{method:write?'POST':'GET',headers:{Authorization:`Bearer ${token}`},body:write?new URLSearchParams(params):undefined,signal:AbortSignal.timeout(20000)});
 const d=await r.json();if(!r.ok||d.error)throw Error(`Meta API rejected request (HTTP ${r.status}, code ${Number(d.error?.code)||0}, subcode ${Number(d.error?.error_subcode)||0})`);return d;
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST'||req.headers.get('origin')!==origin)return json({error:'Request not allowed'},403);
 try{
  if(!/^v\d+\.0$/.test(version))return json({error:'Configure Meta Graph version'},503);
  const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return json({error:'Login required'},401);
  const {data,error}=await db.auth.getUser(jwt);const user=data.user;if(error||!user||!user.email_confirmed_at||(user.banned_until&&new Date(user.banned_until)>new Date()))return json({error:'Active account required'},403);
  const inactive=checked(await db.from('office_agents').select('user_id').eq('user_id',user.id).eq('status','Inactive').limit(1));if(inactive?.length)return json({error:'Inactive account'},403);
  const raw=await req.text();if(raw.length>16000)return json({error:'Request too large'},413);const b=JSON.parse(raw);
  if(!uuid(b.asset_id)||!['list','create_paused','pause','forms'].includes(b.action))return json({error:'Invalid request'},400);
  const a=checked(await db.from('rv_meta_assets').select('id,connection_id,asset_type,meta_asset_id,status,extra').eq('id',b.asset_id).eq('asset_type','ad_account').eq('status','available').maybeSingle());
  if(!a||!/^act_\d{1,30}$/.test(a.meta_asset_id))return json({error:'Advertising account unavailable'},403);
  const c=checked(await db.from('rv_meta_connections').select('id,granted_scopes').eq('id',a.connection_id).eq('owner_user_id',user.id).eq('connection_scope','agent').eq('connection_status','connected').maybeSingle());
  if(!c||!Array.isArray(c.granted_scopes)||!c.granted_scopes.includes('ads_read'))return json({error:'Advertising access unavailable'},403);
  const write=['create_paused','pause'].includes(b.action);if(write&&(!c.granted_scopes.includes('ads_management')||b.confirm!==true))return json({error:'Management permission and confirmation required'},403);
  const secret=checked(await db.from('rv_meta_secret_tokens').select('user_access_token,expires_at').eq('connection_id',c.id).maybeSingle());
  if(!secret||(secret.expires_at&&Date.parse(secret.expires_at)<=Date.now()))return json({error:'Reconnect Meta to renew authorization'},403);
  const key=await readKey(Deno.env.get('RV_META_TOKEN_KEY')||'');const token=await openToken(key,secret.user_access_token,`user:${c.id}`);
  if(b.action==='list'){
   const account=await graph(a.meta_asset_id,token,{fields:'id,name,currency,account_status,timezone_name'});
   const campaigns=await graph(`${a.meta_asset_id}/campaigns`,token,{fields:'id,name,objective,status,effective_status,special_ad_categories',limit:'50',...(typeof b.after==='string'&&b.after.length<2048?{after:b.after}:{})});
   const attempts=checked(await db.from('rv169_campaign_attempts').select('id,request_key,campaign_name,status,provider_id,created_at').eq('owner_user_id',user.id).eq('asset_id',a.id).order('created_at',{ascending:false}).limit(20));
   let insights:unknown=null,insight_error='';try{const result=await graph(`${a.meta_asset_id}/insights`,token,{fields:'spend,impressions,clicks,actions',date_preset:'last_30d',level:'account'});insights=result.data?.[0]||null;}catch(e){insight_error=(e as Error).message;}
   return json({account,campaigns:campaigns.data||[],next:campaigns.paging?.next?campaigns.paging?.cursors?.after||null:null,insights,insight_error,attempts});
  }
  if(b.action==='forms'){
   if(!uuid(b.page_id)||!c.granted_scopes.includes('leads_retrieval'))return json({error:'Lead form permission required'},403);
   const p=checked(await db.from('rv_meta_assets').select('id,meta_asset_id').eq('id',b.page_id).eq('connection_id',c.id).eq('asset_type','facebook_page').eq('status','available').maybeSingle());if(!p||!numeric(p.meta_asset_id))return json({error:'Page unavailable'},403);
   const ps=checked(await db.from('rv_meta_page_tokens').select('page_access_token').eq('asset_id',p.id).maybeSingle());if(!ps)return json({error:'Reconnect Page'},403);
   const pt=await openToken(key,ps.page_access_token,`page:${c.id}:${p.meta_asset_id}`);
   const forms=await graph(`${p.meta_asset_id}/leadgen_forms`,pt,{fields:'id,name,status',limit:'50'});return json({forms:forms.data||[],truncated:!!forms.paging?.next});
  }
  if(b.action==='pause'){
   if(!numeric(b.campaign_id))return json({error:'Invalid campaign'},400);
   const campaign=await graph(b.campaign_id,token,{fields:'id,account_id,status'});
   if(String(campaign.account_id)!==a.meta_asset_id.slice(4))return json({error:'Campaign outside selected account'},403);
   if(campaign.status==='PAUSED')return json({status:'paused'});
   if(campaign.status!=='ACTIVE')return json({error:'Only active campaigns can be paused'},400);
   const r=await graph(b.campaign_id,token,{status:'PAUSED'},true);if(r.success!==true)throw Error('Pause not confirmed; refresh Meta before retrying');return json({status:'paused'});
  }
  if(!uuid(b.request_key)||typeof b.name!=='string'||!b.name.trim()||b.name.length>120||!['OUTCOME_LEADS','OUTCOME_TRAFFIC','OUTCOME_AWARENESS'].includes(b.objective))return json({error:'Invalid campaign details'},400);
  const reserved=await db.from('rv169_campaign_attempts').insert({owner_user_id:user.id,asset_id:a.id,request_key:b.request_key,campaign_name:b.name.trim(),objective:b.objective}).select('id').single();
  if(reserved.error){if(reserved.error.code==='23505')return json({error:'Request already recorded. Check campaign list and history before trying again.'},409);throw Error('Could not reserve campaign request');}
  try{
   const result=await graph(`${a.meta_asset_id}/campaigns`,token,{name:b.name.trim(),objective:b.objective,status:'PAUSED',special_ad_categories:JSON.stringify(['HOUSING']),special_ad_category_country:JSON.stringify(['CA']),buying_type:'AUCTION'},true);
   if(!numeric(result.id))throw Error('Campaign receipt missing');
   checked(await db.from('rv169_campaign_attempts').update({status:'created',provider_id:result.id}).eq('id',reserved.data.id));return json({status:'created',id:result.id});
  }catch(e){await db.from('rv169_campaign_attempts').update({status:'uncertain'}).eq('id',reserved.data.id);return json({error:`${(e as Error).message}. Check Meta campaign list before making another request.`},400);}
 }catch(e){const msg=(e as Error).message;return json({error:msg.startsWith('Meta API rejected')||msg.startsWith('Pause not confirmed')?msg:'Request could not be completed. Check account connection and Meta before retrying.'},400);}
});
