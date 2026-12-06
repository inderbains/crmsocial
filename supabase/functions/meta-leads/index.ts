import {createClient} from 'npm:@supabase/supabase-js@2';
import {openToken,readKey} from './token-crypto.mjs';
const env=(k:string)=>Deno.env.get(k)||'';
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
const origin=new URL(env('APP_URL')).origin;
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,'Content-Type':'application/json'}});
const id=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,40}$/.test(v);
function check<T>(r:{data:T,error:unknown}):T{if(r.error)throw Error('Database operation failed');return r.data;}
async function graph(path:string,token:string,body?:URLSearchParams){const version=env('META_GRAPH_VERSION');if(!/^v\d+\.0$/.test(version))throw Error('Meta version missing');const response=await fetch(`https://graph.facebook.com/${version}/${path}`,{method:body?'POST':'GET',body,headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(10000)});const r=await response.json();if(!response.ok||r.error)throw Error('Meta access failed');return r;}
async function page(assetId:string,owner:string){
 const a=check(await db.from('rv_meta_assets').select('id,connection_id,meta_asset_id').eq('id',assetId).eq('asset_type','facebook_page').eq('status','available').maybeSingle());if(!a||!id(a.meta_asset_id))throw Error('Page unavailable');
 const c=check(await db.from('rv_meta_connections').select('id,granted_scopes').eq('id',a.connection_id).eq('owner_user_id',owner).eq('connection_scope','agent').eq('connection_status','connected').maybeSingle());if(!c||!['leads_retrieval','pages_manage_metadata','pages_manage_ads'].every(s=>c.granted_scopes.includes(s)))throw Error('Lead permissions unavailable');
 const u=await db.auth.admin.getUserById(owner);if(u.error||!u.data.user?.email_confirmed_at||(u.data.user.banned_until&&Date.parse(u.data.user.banned_until)>Date.now()))throw Error('Account unavailable');
 if(check(await db.from('office_agents').select('user_id').eq('user_id',owner).eq('status','Inactive').limit(1))?.length)throw Error('Account inactive');
 const t=check(await db.from('rv_meta_page_tokens').select('page_access_token').eq('asset_id',a.id).single());
 return {pageId:a.meta_asset_id,token:await openToken(await readKey(env('RV_META_TOKEN_KEY')),t.page_access_token,`page:${c.id}:${a.meta_asset_id}`)};
}
async function signature(raw:Uint8Array,header:string){const secret=env('META_APP_SECRET');if(!secret||!/^sha256=[a-f0-9]{64}$/.test(header))return false;const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);const bytes=Uint8Array.from(header.slice(7).match(/../g)!,x=>parseInt(x,16));return crypto.subtle.verify('HMAC',key,bytes,raw);}
async function importEvent(pageId:string,leadId:string){
 if(check(await db.from('rv163_lead_receipts').select('lead_id').eq('lead_id',leadId).maybeSingle()))return;
 const route=check(await db.from('rv163_lead_routes').select('*').eq('page_id',pageId).eq('enabled',true).maybeSingle());if(!route)return;
 const p=await page(route.asset_id,route.owner_user_id);if(p.pageId!==pageId)throw Error('Page mismatch');
 const l=await graph(`${leadId}?fields=id,form_id,ad_id,campaign_id,field_data`,p.token);if(l.id!==leadId||!id(l.form_id)||!Array.isArray(l.field_data))throw Error('Invalid lead response');
 // Verify the form belongs to the routed Page before importing any personal information.
 const form=await graph(`${l.form_id}?fields=id,page_id`,p.token);if(String(form.page_id)!==pageId||form.id!==l.form_id)throw Error('Lead form Page mismatch');
 const fields=new Map<string,string>();for(const f of l.field_data){if(typeof f.name==='string'&&Array.isArray(f.values)&&typeof f.values[0]==='string')fields.set(f.name.toLowerCase(),f.values[0].trim());}
 const get=(...names:string[])=>names.map(n=>fields.get(n)).find(Boolean)||'';
 const name=get('full_name','name')||[get('first_name'),get('last_name')].filter(Boolean).join(' ');
 check(await db.rpc('rv163_import_lead',{p_page:pageId,p_lead:leadId,p_asset:route.asset_id,p_owner:route.owner_user_id,p_name:name,p_email:get('email','email_address'),p_phone:get('phone_number','phone'),p_form:l.form_id,p_ad:id(l.ad_id)?l.ad_id:'',p_campaign:id(l.campaign_id)?l.campaign_id:'',p_area:get('city','preferred_area')}));
}
Deno.serve(async req=>{
 const url=new URL(req.url);
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method==='GET'){const token=env('RV_META_LEAD_VERIFY_TOKEN');return token.length>=32&&url.searchParams.get('hub.mode')==='subscribe'&&url.searchParams.get('hub.verify_token')===token&&url.searchParams.has('hub.challenge')?new Response(url.searchParams.get('hub.challenge'),{headers:{'Content-Type':'text/plain'}}):new Response('Forbidden',{status:403});}
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>262144)return json({error:'Too large'},413);
  const raw=new Uint8Array(await req.arrayBuffer());if(raw.length>262144)return json({error:'Too large'},413);
  const sig=req.headers.get('x-hub-signature-256');
  if(sig!==null){if(!await signature(raw,sig))return json({error:'Forbidden'},403);const body=JSON.parse(new TextDecoder().decode(raw));if(body.object!=='page'||!Array.isArray(body.entry))return json({received:true});
   for(const e of body.entry){if(!id(e.id)||!Array.isArray(e.changes))continue;for(const c of e.changes){if(c.field==='leadgen'&&id(c.value?.leadgen_id)&&String(c.value.page_id)===e.id)await importEvent(e.id,c.value.leadgen_id);}}
   return json({received:true});
  }
  if(req.headers.get('origin')!==origin)return json({error:'Forbidden'},403);
  const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return json({error:'Login required'},401);
  const {data,error}=await db.auth.getUser(jwt);const u=data.user;if(error||!u?.email_confirmed_at||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return json({error:'Login required'},401);
  const b=JSON.parse(new TextDecoder().decode(raw));if(typeof b.asset_id!=='string'||!['enable','disable'].includes(b.action))return json({error:'Invalid request'},400);
  if(b.action==='disable'){check(await db.from('rv163_lead_routes').update({enabled:false}).eq('asset_id',b.asset_id).eq('owner_user_id',u.id));return json({status:'disabled'});}
  if(!['Buyer','Seller','Buyer & seller','Other'].includes(b.contact_type))return json({error:'Choose contact category'},400);
  const p=await page(b.asset_id,u.id);
  // First claim the Page. Never overwrite another agent's route, even if disabled.
  const ins=await db.from('rv163_lead_routes').insert({page_id:p.pageId,owner_user_id:u.id,asset_id:b.asset_id,contact_type:b.contact_type,enabled:false});if(ins.error&&ins.error.code!=='23505')throw Error('Route unavailable');
  const route=check(await db.from('rv163_lead_routes').select('owner_user_id,asset_id').eq('page_id',p.pageId).single());if(route.owner_user_id!==u.id||route.asset_id!==b.asset_id)return json({error:'Page is already assigned. Contact support for a verified transfer.'},409);
  const sub=await graph(`${p.pageId}/subscribed_apps`,p.token,new URLSearchParams({subscribed_fields:'leadgen'}));if(sub.success!==true)throw Error('Meta subscription failed');
  check(await db.from('rv163_lead_routes').update({enabled:true,contact_type:b.contact_type}).eq('page_id',p.pageId).eq('owner_user_id',u.id).eq('asset_id',b.asset_id));return json({status:'enabled'});
 }catch{return json({error:'Lead operation failed. Check Page lead access, form fields and Meta permissions; retry after correction.'},500);}
});
