// RealVolt Meta connector. OAuth and asset discovery only; NO advertising or posting endpoints.
// Deploy with `supabase functions deploy meta-connect --no-verify-jwt`.
// Server-only secrets: META_APP_ID, META_APP_SECRET, META_GRAPH_VERSION, APP_URL,
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. Never use service role or Meta secret in Next.js.
import {createClient} from 'npm:@supabase/supabase-js@2';
import {sealToken,readKey} from './token-crypto.mjs';

const configId=Deno.env.get('META_CONFIG_ID')||'';
const apiVersion=Deno.env.get('META_GRAPH_VERSION')||'';
const encryptionKey=Deno.env.get('RV_META_TOKEN_KEY')||'';
const configured=()=>/^v[0-9]+\.0$/.test(apiVersion)&&/^\d+$/.test(configId)&&!!appId&&!!appSecret&&!!appUrl&&!!supaUrl&&!!serviceKey; 
const appId=Deno.env.get('META_APP_ID')||'';
const appSecret=Deno.env.get('META_APP_SECRET')||'';
const appUrl=Deno.env.get('APP_URL')||'';
const supaUrl=Deno.env.get('SUPABASE_URL')||'';
const serviceKey=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const db=createClient(supaUrl,serviceKey,{auth:{persistSession:false}});
const callbackUrl=`${supaUrl}/functions/v1/meta-connect`;
// Permissions are defined in the Meta Login for Business configuration; this function only discovers assets.
const siteOrigin=()=>new URL(appUrl).origin;
const cors={
 'Access-Control-Allow-Origin':appUrl?siteOrigin():'null',
 'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
 'Access-Control-Allow-Methods':'POST, OPTIONS',
 'Vary':'Origin',
 'Content-Type':'application/json',
 'Cache-Control':'no-store',
};
const json=(payload:unknown,status=200)=>new Response(JSON.stringify(payload),{status,headers:cors});
const redirect=(status:string,scope?:'agent'|'brokerage')=>{
 const u=new URL('/workspace/',siteOrigin());u.searchParams.set('meta',status);
 if(scope==='brokerage')u.searchParams.set('meta_scope','brokerage');
 return new Response(null,{status:303,headers:{Location:u.toString(),'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
};
const graphBase=`https://graph.facebook.com/${apiVersion}`;
async function graph(path:string,token:string,params:Record<string,string>={}){
 const u=new URL(`${graphBase}/${path.replace(/^\//,'')}`);
 Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));
 const res=await fetch(u,{headers:{Authorization:`Bearer ${token}`}});
 const result=await res.json();
 if(!res.ok || result?.error)throw Error(`Meta Graph API request failed (${res.status})`);
 return result;
}
async function graphList(path:string,token:string,fields:string){
 const output:any[]=[];let after='';
 // Bound pagination, never fetch URLs supplied by an external response.
 for(let i=0;i<5;i++){
  const data=await graph(path,token,{fields,limit:'100',...(after?{after}:{})});
  output.push(...(data.data||[]));
  const next=data.paging?.cursors?.after;
  if(!next||next===after)break;after=next;
 }
 return output;
}
async function sha256(value:string){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('')}
async function authUser(req:Request){const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)throw Error('Login required');const {data,error}=await db.auth.getUser(jwt);if(error||!data.user)throw Error('Login required');return data.user}
async function activeUser(userId:string){
 const {data,error}=await db.auth.admin.getUserById(userId);
 if(error||!data.user||!data.user.email_confirmed_at)return false;
 if(data.user.banned_until&&new Date(data.user.banned_until).getTime()>Date.now())return false;
 const inactive=await db.from('office_agents').select('user_id').eq('user_id',userId).eq('status','Inactive').limit(1);
 if(inactive.error)throw inactive.error;
 return !inactive.data?.length;
}
async function officeAllowed(userId:string,brokerageId:string){
 const {data,error}=await db.rpc('rv147_admin',{p_user:userId,p_brokerage:brokerageId});
 if(error)throw error;return data===true;
}
async function canAccess(userId:string,connectionId:string){
 const {data,error}=await db.from('rv_meta_connections').select('id,owner_user_id,connection_scope,brokerage_id').eq('id',connectionId).maybeSingle();
 if(error)throw error;
 if(!data)return false;
 return data.connection_scope==='agent'?data.owner_user_id===userId:!!data.brokerage_id&&await officeAllowed(userId,data.brokerage_id);
}
async function post(req:Request){
 if(!appUrl||!supaUrl||!serviceKey)return json({error:'Connector environment is incomplete'},503);
 if(req.headers.get('origin')&&req.headers.get('origin')!==siteOrigin())return json({error:'Origin not allowed'},403);
 let user;try{user=await authUser(req)}catch{return json({error:'Sign in to RealVolt first'},401)}
 if(!await activeUser(user.id))return json({error:'Active account required'},403);
 let body:any;try{body=await req.json()}catch{return json({error:'Invalid request'},400)}
 if(body?.action==='start'){
  if(!configured())return json({error:'Meta developer application is not configured yet'},503);
  try{await readKey(encryptionKey)}catch{return json({error:'Meta token encryption is not configured'},503)}
  const scope=body.scope==='brokerage'?'brokerage':'agent';
  const brokerageId=scope==='brokerage'?String(body.brokerage_id||''):null;
  if(scope==='brokerage'&&(!brokerageId||!await officeAllowed(user.id,brokerageId)))return json({error:'Brokerage admin permission required'},403);
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  const state=Array.from(bytes).map(x=>x.toString(16).padStart(2,'0')).join('');
  const {error}=await db.from('rv_meta_oauth_states').insert({
   state_hash:await sha256(state),owner_user_id:user.id,connection_scope:scope,brokerage_id:brokerageId,
   expires_at:new Date(Date.now()+10*60_000).toISOString(),
  });
  if(error)throw error;
  const url=new URL('https://www.facebook.com/'+apiVersion+'/dialog/oauth');
  url.searchParams.set('client_id',appId);url.searchParams.set('redirect_uri',callbackUrl);
  url.searchParams.set('response_type','code');url.searchParams.set('config_id',configId);url.searchParams.set('override_default_response_type','true');
  url.searchParams.set('state',state);
  return json({authorization_url:url.toString()});
 }
 if(body?.action==='disconnect'){
  const id=String(body.connection_id||'');
  if(!id||!await canAccess(user.id,id))return json({error:'Connection unavailable'},403);
  const {error}=await db.from('rv_meta_connections').delete().eq('id',id);if(error)throw error;
  return json({ok:true});
 }
 if(body?.action==='default'){
  const id=String(body.connection_id||'');const assetId=String(body.asset_id||'');
  if(!id||!await canAccess(user.id,id))return json({error:'Connection unavailable'},403);
  const {data:conn,error:connErr}=await db.from('rv_meta_connections').select('id').eq('id',id).eq('connection_status','connected').maybeSingle();
  if(connErr)throw connErr;if(!conn)return json({error:'Reconnect Meta first'},409);
  const {data:asset,error}=await db.from('rv_meta_assets').select('id,asset_type').eq('id',assetId).eq('connection_id',id).eq('status','available').maybeSingle();
  if(error)throw error;if(!asset)return json({error:'Asset unavailable'},400);
  const {error:e1}=await db.from('rv_meta_assets').update({is_default:false}).eq('connection_id',id).eq('asset_type',asset.asset_type);
  if(e1)throw e1;
  const {error:e2}=await db.from('rv_meta_assets').update({is_default:true}).eq('id',assetId);if(e2)throw e2;
  return json({ok:true});
 }
 return json({error:'Unsupported action'},400);
}
async function callback(req:Request){
 if(!configured())return json({error:'Connector environment is incomplete'},503);
 const key=await readKey(encryptionKey);
 const url=new URL(req.url);
 if(url.searchParams.get('error')||!url.searchParams.get('code')||!url.searchParams.get('state'))return redirect('cancelled');
 const stateHash=await sha256(url.searchParams.get('state')!);
 // Single-use state; consume before Meta exchange.
 const {data:state,error:stateErr}=await db.from('rv_meta_oauth_states').delete().eq('state_hash',stateHash).select('owner_user_id,connection_scope,brokerage_id,expires_at').maybeSingle();
 if(stateErr||!state||new Date(state.expires_at).getTime()<Date.now())return redirect('expired');
 if(!await activeUser(state.owner_user_id))return redirect('unauthorized',state.connection_scope);
 if(state.connection_scope==='brokerage'&&(!state.brokerage_id||!await officeAllowed(state.owner_user_id,state.brokerage_id)))return redirect('unauthorized',state.connection_scope);
 try{
  const exchange=new URL(`${graphBase}/oauth/access_token`);
  exchange.search=new URLSearchParams({client_id:appId,client_secret:appSecret,redirect_uri:callbackUrl,code:url.searchParams.get('code')!}).toString();
  const raw=await fetch(exchange);const short=await raw.json();
  if(!raw.ok||!short.access_token)throw Error('Could not exchange Meta authorization code');
  let accessToken=String(short.access_token);let expires=Number(short.expires_in||3600);
  const long=new URL(`${graphBase}/oauth/access_token`);
  long.search=new URLSearchParams({grant_type:'fb_exchange_token',client_id:appId,client_secret:appSecret,fb_exchange_token:accessToken}).toString();
  const prolonged=await fetch(long);const longData=await prolonged.json();
  if(prolonged.ok&&longData.access_token){accessToken=String(longData.access_token);expires=Number(longData.expires_in||expires)}
  const profile=await graph('me',accessToken,{fields:'id,name'});
  let scopes:string[]=[];
  try{const perms=await graph('me/permissions',accessToken);scopes=(perms.data||[]).filter((p:any)=>p.status==='granted').map((p:any)=>p.permission)}catch{ throw Error('Could not verify granted Meta permissions'); }
  const row={owner_user_id:state.owner_user_id,connection_scope:state.connection_scope,brokerage_id:state.brokerage_id,
   meta_user_id:String(profile.id),meta_user_name:String(profile.name||''),granted_scopes:scopes,connection_status:'needs_reauthorization',updated_at:new Date().toISOString()};
  // Compare brokerage id without ever treating an office connection as an agent connection.
  const finder=db.from('rv_meta_connections').select('id').eq('owner_user_id',state.owner_user_id)
   .eq('connection_scope',state.connection_scope).eq('meta_user_id',row.meta_user_id);
  const {data:found,error:findErr}=state.brokerage_id
    ?await finder.eq('brokerage_id',state.brokerage_id).maybeSingle()
    :await finder.is('brokerage_id',null).maybeSingle();
  if(findErr)throw findErr;
  const id=found?.id||crypto.randomUUID();
  const pages=scopes.includes('pages_show_list')?await graphList('me/accounts',accessToken,scopes.includes('instagram_basic')?'id,name,access_token,instagram_business_account{id,username}':'id,name,access_token'):[];
  const ads=scopes.includes('ads_read')?await graphList('me/adaccounts',accessToken,'id,name,account_status,currency'):[];
  const assets=[
   ...await Promise.all(pages.map(async p=>({asset_type:'facebook_page',meta_asset_id:String(p.id),asset_name:String(p.name||'Facebook Page').slice(0,220),status:'available',extra:{},token:p.access_token?await sealToken(key,String(p.access_token),`page:${id}:${String(p.id)}`):null}))),
   ...pages.filter(p=>p.instagram_business_account?.id).map(p=>({asset_type:'instagram_account',meta_asset_id:String(p.instagram_business_account.id),asset_name:String(p.instagram_business_account.username||'Instagram').slice(0,220),status:'available',extra:{facebook_page_id:String(p.id)}})),
   ...ads.map(a=>({asset_type:'ad_account',meta_asset_id:String(a.id),asset_name:String(a.name||a.id).slice(0,220),status:Number(a.account_status)===1?'available':'restricted',extra:{currency:String(a.currency||'')}})),
  ];
  const token=await sealToken(key,accessToken,`user:${id}`);
  const {error:saveError}=await db.rpc('rv161_store_meta_connection',{
   p_id:id,p_owner:state.owner_user_id,p_scope:state.connection_scope,p_brokerage:state.brokerage_id,
   p_meta_user:row.meta_user_id,p_name:row.meta_user_name,p_scopes:scopes,p_token:token,
   p_expiry:new Date(Date.now()+expires*1000).toISOString(),p_assets:assets
  });
  if(saveError)throw Error('Could not save Meta connection');
  return redirect('connected',state.connection_scope);
 }catch(e){console.error('Meta connection failed');return redirect('failed',state.connection_scope)}
}
Deno.serve(async req=>{
 try{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method==='POST')return await post(req);
  if(req.method==='GET')return await callback(req);
  return json({error:'Method not allowed'},405);
 }catch(error){console.error('Meta connector error');return json({error:'Meta connection could not be completed'},500)}
});
