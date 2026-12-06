import {createClient} from 'npm:@supabase/supabase-js@2';
import {openToken,readKey} from './token-crypto.mjs';
const env=(k:string)=>Deno.env.get(k)||'';
const db=createClient(env('SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
const origin=new URL(env('APP_URL')).origin;
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{...cors,'Content-Type':'application/json'}});
const id=(v:unknown):v is string=>typeof v==='string'&&/^\d{1,40}$/.test(v);
function check<T>(r:{data:T,error:unknown}):T{if(r.error){const e=r.error as {code?:string};throw Error('Database operation failed; code '+(typeof e.code==='string'&&/^[A-Z0-9]{5}$/.test(e.code)?e.code:'unknown'));}return r.data;}
async function graph(path:string,token:string,body?:URLSearchParams){const version=env('META_GRAPH_VERSION');if(!/^v\d+\.0$/.test(version))throw Error('Meta version missing');const response=await fetch(`https://graph.facebook.com/${version}/${path}`,{method:body?'POST':'GET',body,headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(10000)});const r=await response.json();if(!response.ok||r.error){const e=r.error||{};throw Error(`Meta HTTP ${response.status}; code ${Number(e.code)||0}; subcode ${Number(e.error_subcode)||0}`);}return r;}
async function page(assetId:string,owner:string){
 const a=check(await db.from('rv_meta_assets').select('id,connection_id,meta_asset_id').eq('id',assetId).eq('asset_type','facebook_page').eq('status','available').maybeSingle());if(!a||!id(a.meta_asset_id))throw Error('Page unavailable');
 const c=check(await db.from('rv_meta_connections').select('id,granted_scopes').eq('id',a.connection_id).eq('owner_user_id',owner).eq('connection_scope','agent').eq('connection_status','connected').maybeSingle());if(!c||!['leads_retrieval','pages_manage_metadata','pages_manage_ads'].every(s=>c.granted_scopes.includes(s)))throw Error('Lead permissions unavailable');
 const u=await db.auth.admin.getUserById(owner);if(u.error||!u.data.user?.email_confirmed_at||(u.data.user.banned_until&&Date.parse(u.data.user.banned_until)>Date.now()))throw Error('Account unavailable');
 if(check(await db.from('office_agents').select('user_id').eq('user_id',owner).eq('status','Inactive').limit(1))?.length)throw Error('Account inactive');
 const t=check(await db.from('rv_meta_page_tokens').select('page_access_token').eq('asset_id',a.id).single());
 return {pageId:a.meta_asset_id,token:await openToken(await readKey(env('RV_META_TOKEN_KEY')),t.page_access_token,`page:${c.id}:${a.meta_asset_id}`)};
}
async function signature(raw:Uint8Array,header:string){const secret=env('META_APP_SECRET');if(!secret||!/^sha256=[a-f0-9]{64}$/.test(header))return false;const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);const bytes=Uint8Array.from(header.slice(7).match(/../g)!,x=>parseInt(x,16));return crypto.subtle.verify('HMAC',key,bytes,raw);}
async function importEvent(pageId:string,leadId:string,expectedOwner?:string,source?:string){
 const route=check(await db.from('rv163_lead_routes').select('*').eq('page_id',pageId).eq('enabled',true).maybeSingle());if(!route||(expectedOwner&&route.owner_user_id!==expectedOwner)){console.info('rv163b: no enabled matching route');return 'no_route';}
 const log=async(stage:string,detail='')=>{const result=await db.from('rv163b_lead_diagnostics').insert({owner_user_id:route.owner_user_id,page_id:pageId,lead_id:leadId,stage,detail});if(result.error)console.error('rv163b: diagnostic write failed');};
 let step='received';
 try{
 await log(step,source||(expectedOwner?'Manual test import':'Signed webhook'));
 if(check(await db.from('rv163_lead_receipts').select('lead_id').eq('lead_id',leadId).eq('owner_user_id',route.owner_user_id).maybeSingle())){await log('duplicate');return 'duplicate';}
 step='page_access';await log(step);
 const p=await page(route.asset_id,route.owner_user_id);if(p.pageId!==pageId)throw Error('Page mismatch');
 step='retrieve_lead';await log(step);
 const l=await graph(`${leadId}?fields=id,form_id,ad_id,campaign_id,field_data`,p.token);if(l.id!==leadId||!id(l.form_id)||!Array.isArray(l.field_data))throw Error('Invalid lead response');
 // Verify the form belongs to the routed Page before importing any personal information.
 step='verify_form';await log(step);
 const form=await graph(`${l.form_id}?fields=id,page_id`,p.token);if(String(form.page_id)!==pageId||form.id!==l.form_id)throw Error('Lead form Page mismatch');
 const fields=new Map<string,string>();for(const f of l.field_data){if(typeof f.name==='string'&&Array.isArray(f.values)&&typeof f.values[0]==='string')fields.set(f.name.toLowerCase(),f.values[0].trim());}
 const get=(...names:string[])=>names.map(n=>fields.get(n)).find(Boolean)||'';
 const name=get('full_name','name')||[get('first_name'),get('last_name')].filter(Boolean).join(' ');
 step='crm_import';await log(step);
 const result=check(await db.rpc('rv163_import_lead',{p_page:pageId,p_lead:leadId,p_asset:route.asset_id,p_owner:route.owner_user_id,p_name:name,p_email:get('email','email_address'),p_phone:get('phone_number','phone'),p_form:l.form_id,p_ad:id(l.ad_id)?l.ad_id:'',p_campaign:id(l.campaign_id)?l.campaign_id:'',p_area:get('city','preferred_area')}));
 await log('completed',result==='imported'?'CRM import completed':'CRM import returned a non-import result');return result;
 }catch(e){const message=e instanceof Error?e.message:'';const safe=/^(Meta HTTP \d+; code \d+; subcode \d+|Database operation failed; code [A-Z0-9a-z]+|Page unavailable|Lead permissions unavailable|Account unavailable|Account inactive|Page mismatch|Invalid lead response|Lead form Page mismatch|Meta version missing)$/.test(message)?message:'Operation failed';await log('failed',step+': '+safe);throw Error('Lead processing failed at '+step);}
}
// Server-only scheduler. Never accepts an owner or Page supplied by a caller.
async function schedulerOK(value:string){
 const secret=env('RV_META_SCHEDULER_SECRET');if(secret.length<32||!value)return false;
 const enc=new TextEncoder();const a=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(secret))),b=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)));let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
function nextCursor(response:any):string|null{
 if(!response.paging?.next)return null;
 const c=response.paging?.cursors?.after;if(typeof c!=='string'||!c||c.length>4096)throw Error('Invalid Meta pagination');return c;
}
async function syncPage(s:any,deadline:number){
 const route=check(await db.from('rv163_lead_routes').select('*').eq('page_id',s.page_id).eq('owner_user_id',s.owner_user_id).eq('enabled',true).maybeSingle());
 const finish=async(values:any)=>{const r=await db.from('rv163c_sync_state').update({...values,lease_id:null,lease_until:null}).eq('page_id',s.page_id).eq('lease_id',s.lease_id);check(r);};
 let cp=s.checkpoint||{};
 try{
  if(!route) {await finish({status:'disabled',detail:'Page disabled',next_due:new Date(Date.now()+300000).toISOString()});return;}
  const p=await page(route.asset_id,route.owner_user_id);if(p.pageId!==s.page_id)throw Error('Page mismatch');
  // Start at route creation; subsequently overlap the last complete scan by an hour.
  if(!cp.started){cp={started:new Date().toISOString(),since:Math.max(Date.parse(route.created_at),s.last_success_at?Date.parse(s.last_success_at)-3600000:0),forms:[],formAfter:null,formsDone:false,leadAfter:null,failed:false};}
  const save=async()=>{check(await db.from('rv163c_sync_state').update({checkpoint:cp}).eq('page_id',s.page_id).eq('lease_id',s.lease_id));};
  while(Date.now()<deadline-32000){
   if(!cp.forms.length){
    if(cp.formsDone){await finish({checkpoint:{},status:cp.failed?'retry':'success',detail:cp.failed?'Some leads failed; see diagnostics. Scan will retry.':'Authorized form scan completed.',...(cp.failed?{}:{last_success_at:cp.started}),next_due:new Date(Date.now()+240000).toISOString()});return;}
    const q=new URLSearchParams({fields:'id',limit:'25'});if(cp.formAfter)q.set('after',cp.formAfter);
    const f=await graph(`${p.pageId}/leadgen_forms?${q}`,p.token);if(!Array.isArray(f.data)||f.data.some((x:any)=>!id(x.id)))throw Error('Invalid forms response');
    cp.forms=f.data.map((x:any)=>x.id);cp.formAfter=nextCursor(f);cp.formsDone=!cp.formAfter;await save();continue;
   }
   const formId=cp.forms[0];const q=new URLSearchParams({fields:'id,created_time',limit:'5',filtering:JSON.stringify([{field:'time_created',operator:'GREATER_THAN',value:Math.floor(cp.since/1000)-1}])});if(cp.leadAfter)q.set('after',cp.leadAfter);
   const leads=await graph(`${formId}/leads?${q}`,p.token);if(!Array.isArray(leads.data)||leads.data.some((x:any)=>!id(x.id)||!Number.isFinite(Date.parse(x.created_time))))throw Error('Invalid leads response');
   for(const l of leads.data){
    if(Date.now()>deadline-32000){await finish({checkpoint:cp,status:'continuing',detail:'Scan will resume automatically',next_due:new Date().toISOString()});return;}
    if(Date.parse(l.created_time)<cp.since)continue;
    // Existing receipt check avoids repeating diagnostics on every overlapping scan.
    if(check(await db.from('rv163_lead_receipts').select('lead_id').eq('lead_id',l.id).eq('owner_user_id',route.owner_user_id).maybeSingle()))continue;
    try{const result=await importEvent(p.pageId,l.id,route.owner_user_id,'Automatic background sync');if(!['imported','duplicate'].includes(result))cp.failed=true;}catch{cp.failed=true;}
    await save();
   }
   cp.leadAfter=nextCursor(leads);if(!cp.leadAfter)cp.forms.shift();await save();
  }
  await finish({checkpoint:cp,status:'continuing',detail:'Scan will resume automatically',next_due:new Date().toISOString()});
 }catch(e){const m=e instanceof Error?e.message:'';const detail=/^(Meta HTTP \d+; code \d+; subcode \d+|Page unavailable|Lead permissions unavailable|Account unavailable|Account inactive|Page mismatch|Meta version missing|Invalid Meta pagination|Invalid forms response|Invalid leads response)$/.test(m)?m:'Synchronization failed; retry scheduled';await finish({checkpoint:{},status:'retry',detail,next_due:new Date(Date.now()+240000).toISOString()});}
}
async function runSync(){const deadline=Date.now()+85000;let count=0;while(count<3&&Date.now()<deadline-35000){const rows=check(await db.rpc('rv163c_claim'));if(!rows?.length)break;await syncPage(rows[0],deadline);count++;}return {processed:count};}

Deno.serve(async req=>{
 const url=new URL(req.url);
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method==='GET'){const token=env('RV_META_LEAD_VERIFY_TOKEN');return token.length>=32&&url.searchParams.get('hub.mode')==='subscribe'&&url.searchParams.get('hub.verify_token')===token&&url.searchParams.has('hub.challenge')?new Response(url.searchParams.get('hub.challenge'),{headers:{'Content-Type':'text/plain'}}):new Response('Forbidden',{status:403});}
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 try{
  if(Number(req.headers.get('content-length')||0)>262144)return json({error:'Too large'},413);
  const raw=new Uint8Array(await req.arrayBuffer());if(raw.length>262144)return json({error:'Too large'},413);
  const scheduler=req.headers.get('x-rv-scheduler');
  if(scheduler!==null){if(!await schedulerOK(scheduler))return json({error:'Forbidden'},403);const b=JSON.parse(new TextDecoder().decode(raw));if(b.action!=='auto_sync')return json({error:'Invalid action'},400);return json(await runSync());}
  const sig=req.headers.get('x-hub-signature-256');
  if(sig!==null){if(!await signature(raw,sig))return json({error:'Forbidden'},403);const body=JSON.parse(new TextDecoder().decode(raw));if(body.object!=='page'||!Array.isArray(body.entry)){console.info('rv163b: signed non-Page/sample payload ignored');return json({received:true});}
   for(const e of body.entry){if(!id(e.id)||!Array.isArray(e.changes))continue;for(const c of e.changes){if(c.field==='leadgen'&&id(c.value?.leadgen_id)&&String(c.value.page_id)===e.id)await importEvent(e.id,c.value.leadgen_id);}}
   return json({received:true});
  }
  if(req.headers.get('origin')!==origin)return json({error:'Forbidden'},403);
  const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return json({error:'Login required'},401);
  const {data,error}=await db.auth.getUser(jwt);const u=data.user;if(error||!u?.email_confirmed_at||(u.banned_until&&Date.parse(u.banned_until)>Date.now()))return json({error:'Login required'},401);
  const b=JSON.parse(new TextDecoder().decode(raw));if(typeof b.asset_id!=='string'||!['enable','disable','test_import'].includes(b.action))return json({error:'Invalid request'},400);
  if(b.action==='test_import'){if(!id(b.lead_id))return json({error:'Enter a numeric Meta lead ID'},400);const route=check(await db.from('rv163_lead_routes').select('page_id').eq('asset_id',b.asset_id).eq('owner_user_id',u.id).eq('enabled',true).maybeSingle());if(!route)return json({error:'Enable your Page first'},400);const result=await importEvent(route.page_id,b.lead_id,u.id);return json({status:result});}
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
