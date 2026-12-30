import {createClient} from 'npm:@supabase/supabase-js@2';
import {openToken,readKey} from './token-crypto.mjs';
import {uuid,numeric,schedule,validatePlan,targeting,imageBytes} from './policy.mjs';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
const origin=new URL(Deno.env.get('APP_URL')!).origin;
const version=Deno.env.get('META_GRAPH_VERSION')||'';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
function checked<T>(r:{data:T;error:unknown}):T{if(r.error)throw Error('Database operation failed');return r.data;}
class PublicError extends Error{}
async function graph(path:string,token:string,params:Record<string,string>={},write=false){
 const url=new URL('https://graph.facebook.com/'+version+'/'+path);
 if(!write)url.search=new URLSearchParams(params).toString();
 const r=await fetch(url,{method:write?'POST':'GET',headers:{Authorization:'Bearer '+token},body:write?new URLSearchParams(params):undefined,signal:AbortSignal.timeout(12000)});
 const d=await r.json();if(!r.ok||d.error)throw new PublicError('Meta API rejected the request (code '+(Number(d.error?.code)||0)+', subcode '+(Number(d.error?.error_subcode)||0)+'). Check Meta permissions and account setup.');return d;
}
const receipt=(d:{id?:string})=>{if(!numeric(d.id))throw new PublicError('Meta did not return an object receipt.');return d.id!;};
const geo=async(token:string,q:string)=>{if(typeof q!=='string'||q.trim().length<2||q.length>80)throw new PublicError('Enter a Canadian city name.');const d=await graph('search',token,{type:'adgeolocation',location_types:JSON.stringify(['city']),country_code:'CA',q:q.trim(),limit:'30'});return (d.data||[]).filter((x:any)=>numeric(String(x.key))&&x.country_code==='CA'&&x.type==='city').map((x:any)=>({key:String(x.key),name:String(x.name||''),region:String(x.region||''),country_code:'CA',type:'city'}));};
const historyFields='id,plan_id,asset_id,state,snapshot,campaign_id,adset_id,creative_id,ad_id,created_at';
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST'||req.headers.get('origin')!==origin)return json({error:'Request not allowed'},403);
 let reservation:string|null=null;
 try{
  if(!/^v\d+\.0$/.test(version))throw new PublicError('Meta Graph version is not configured.');
  const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return json({error:'Login required'},401);
  const {data,error}=await db.auth.getUser(jwt);const user=data.user;if(error||!user||!user.email_confirmed_at||(user.banned_until&&new Date(user.banned_until)>new Date()))return json({error:'Active account required'},403);
  const inactive=checked(await db.from('office_agents').select('user_id').eq('user_id',user.id).eq('status','Inactive').limit(1));if(inactive?.length)return json({error:'Inactive account'},403);
  const raw=await req.text();if(raw.length>4100000)return json({error:'Request too large'},413);const b=JSON.parse(raw);
  if(b.action==='history'){const rows=checked(await db.from('rv258_meta_submissions').select(historyFields).eq('owner_user_id',user.id).order('created_at',{ascending:false}).limit(100));return json({submissions:rows});}
  if(!uuid(b.asset_id)||!['account','cities','forms','submit'].includes(b.action))return json({error:'Invalid request'},400);
  const a=checked(await db.from('rv_meta_assets').select('id,connection_id,meta_asset_id,asset_name').eq('id',b.asset_id).eq('asset_type','ad_account').eq('status','available').maybeSingle());
  if(!a||!/^act_\d{1,30}$/.test(a.meta_asset_id))return json({error:'Select an authorized advertising account'},403);
  const c=checked(await db.from('rv_meta_connections').select('id,granted_scopes').eq('id',a.connection_id).eq('owner_user_id',user.id).eq('connection_scope','agent').eq('connection_status','connected').maybeSingle());
  if(!c||!Array.isArray(c.granted_scopes)||!c.granted_scopes.includes('ads_read'))return json({error:'Agent advertising access unavailable'},403);
  const secret=checked(await db.from('rv_meta_secret_tokens').select('user_access_token,expires_at').eq('connection_id',c.id).maybeSingle());
  if(!secret||(secret.expires_at&&Date.parse(secret.expires_at)<=Date.now()))throw new PublicError('Reconnect Meta to renew authorization.');
  const key=await readKey(Deno.env.get('RV_META_TOKEN_KEY')||'');const token=await openToken(key,secret.user_access_token,'user:'+c.id);
  const account=await graph(a.meta_asset_id,token,{fields:'id,name,currency,account_status,timezone_name'});
  if(b.action==='account')return json({account,can_submit:c.granted_scopes.includes('ads_management')});
  if(b.action==='cities')return json({cities:await geo(token,b.query)});
  const page_id=b.action==='forms'?b.page_id:null;
  async function getPage(id:unknown){
   if(!uuid(id))throw new PublicError('Select an authorized Facebook Page.');
   const p=checked(await db.from('rv_meta_assets').select('id,meta_asset_id').eq('id',id).eq('connection_id',c!.id).eq('asset_type','facebook_page').eq('status','available').maybeSingle());if(!p||!numeric(p.meta_asset_id))throw new PublicError('Page unavailable.');return p;
  }
  async function getForms(p:{id:string;meta_asset_id:string}){
   if(!c!.granted_scopes.includes('leads_retrieval'))throw new PublicError('Lead form permission required. Reconnect Meta.');
   const ps=checked(await db.from('rv_meta_page_tokens').select('page_access_token').eq('asset_id',p.id).maybeSingle());if(!ps)throw new PublicError('Reconnect the Facebook Page.');
   const pt=await openToken(key,ps.page_access_token,'page:'+c!.id+':'+p.meta_asset_id);
   const forms=await graph(p.meta_asset_id+'/leadgen_forms',pt,{fields:'id,name,status',limit:'100'});
   return (forms.data||[]).filter((f:any)=>numeric(f.id)&&f.status==='ACTIVE').map((f:any)=>({id:f.id,name:String(f.name||'Lead form')}));
  }
  if(b.action==='forms')return json({forms:await getForms(await getPage(page_id))});
  if(!c.granted_scopes.includes('ads_management')||b.confirm!==true||b.rights!==true||!uuid(b.plan_id))return json({error:'Management permission, budget confirmation and image rights are required'},403);
  const plan=checked(await db.from('meta_ad_plans').select('*').eq('id',b.plan_id).eq('user_id',user.id).maybeSingle());
  if(!plan||plan.meta_ad_account_id!==a.id||plan.meta_connection_id!==c.id||plan.status==='Archived')throw new PublicError('Save a campaign for this authorized account first.');
  let settings:any,timing:any,art:any;
  try{settings=validatePlan(plan);timing=schedule(plan,account);art=imageBytes(b.image);}catch(e){throw new PublicError((e as Error).message);}
  if(b.confirm_cents!==timing.lifetime_budget||b.confirm_timezone!==timing.timezone)throw new PublicError('Your approved budget or account timezone has changed. Review again.');
  const p=await getPage(plan.meta_page_id);
  const draft=checked(await db.from('social_drafts').select('payload').eq('id',plan.creative_draft_id).eq('user_id',user.id).maybeSingle());
  if(!draft?.payload||draft.payload.purpose!=='ad'||!['upload','property'].includes(draft.payload.photoSource)||!draft.payload.photo)throw new PublicError('Choose your own paid ad design with an authorized photo.');
  let ig:string|null=null;
  if(plan.placements.includes('Instagram')){
   const insta=checked(await db.from('rv_meta_assets').select('meta_asset_id').eq('id',plan.meta_instagram_id).eq('connection_id',c.id).eq('asset_type','instagram_account').eq('status','available').maybeSingle());
   if(!insta||!numeric(insta.meta_asset_id))throw new PublicError('Choose an authorized Instagram account.');
   const linked=await graph(p.meta_asset_id,token,{fields:'instagram_business_account'});
   if(String(linked.instagram_business_account?.id)!==insta.meta_asset_id)throw new PublicError('Select the Instagram professional account linked to this Facebook Page.');
   ig=insta.meta_asset_id;
  }
  const city=settings.audience==='city'?(await geo(token,settings.city_query)).find((x:any)=>x.key===settings.city_key):null;
  let target:any;try{target=targeting(plan,settings,city);}catch(e){throw new PublicError((e as Error).message);}
  const leads=plan.campaign_goal==='instant_leads';
  if(leads&&!(await getForms(p)).some((f:any)=>f.id===settings.form_id))throw new PublicError('Selected lead form is no longer active or authorized.');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',art.bytes))).map(x=>x.toString(16).padStart(2,'0')).join('');
  const snapshot={name:plan.campaign_name,objective:plan.campaign_goal,account:account.name,account_id:a.meta_asset_id.slice(4),page:p.meta_asset_id,instagram:ig,headline:plan.headline,description:plan.description,link:plan.destination_url,cta:plan.call_to_action,form_id:leads?settings.form_id:null,creative_sha256:hash,audience:city?city.name+', '+city.region+' (30 km)':'Canada',targeting:target,...timing};
  const reserved=await db.from('rv258_meta_submissions').insert({owner_user_id:user.id,plan_id:plan.id,asset_id:a.id,snapshot}).select('id').single();
  if(reserved.error){if(reserved.error.code==='23505')throw new PublicError('This plan has already been submitted. Check Submission history or Meta before creating another.');throw Error('Reserve failed');}
  reservation=reserved.data.id;
  const persist=async(values:Record<string,string>)=>checked(await db.from('rv258_meta_submissions').update(values).eq('id',reservation).eq('owner_user_id',user.id));
  // Every provider object is PAUSED. No activation path in this pilot.
  const campaign=receipt(await graph(a.meta_asset_id+'/campaigns',token,{name:plan.campaign_name,objective:leads?'OUTCOME_LEADS':'OUTCOME_TRAFFIC',buying_type:'AUCTION',is_adset_budget_sharing_enabled:'false',special_ad_categories:JSON.stringify(['HOUSING']),special_ad_category_country:JSON.stringify(['CA']),status:'PAUSED'},true));
  await persist({campaign_id:campaign});
  const adset=receipt(await graph(a.meta_asset_id+'/adsets',token,{name:plan.campaign_name+' — Audience',campaign_id:campaign,billing_event:'IMPRESSIONS',optimization_goal:leads?'LEAD_GENERATION':'LINK_CLICKS',bid_strategy:'LOWEST_COST_WITHOUT_CAP',destination_type:leads?'ON_AD':'WEBSITE',...(leads?{promoted_object:JSON.stringify({page_id:p.meta_asset_id})}:{}),lifetime_budget:String(timing.lifetime_budget),start_time:timing.start_time,end_time:timing.end_time,targeting:JSON.stringify(target),status:'PAUSED'},true));
  await persist({adset_id:adset});
  const images=await graph(a.meta_asset_id+'/adimages',token,{bytes:art.base64},true);
  const image=Object.values(images.images||{})[0] as {hash?:string}|undefined;
  if(!image?.hash||!/^[a-f0-9]{32,128}$/i.test(image.hash))throw new PublicError('Meta did not return an image receipt.');
  const story={page_id:p.meta_asset_id,...(ig?{instagram_user_id:ig}:{}),link_data:{image_hash:image.hash,link:plan.destination_url,message:plan.description,name:plan.headline,call_to_action:{type:leads?'SIGN_UP':plan.call_to_action,value:leads?{lead_gen_form_id:settings.form_id}:{link:plan.destination_url}}}};
  const creative=receipt(await graph(a.meta_asset_id+'/adcreatives',token,{name:plan.campaign_name+' — Creative',object_story_spec:JSON.stringify(story)},true));
  await persist({creative_id:creative});
  const ad=receipt(await graph(a.meta_asset_id+'/ads',token,{name:plan.campaign_name+' — Ad',adset_id:adset,creative:JSON.stringify({creative_id:creative}),status:'PAUSED'},true));
  await persist({ad_id:ad,state:'paused'});
  reservation=null;return json({state:'paused',campaign_id:campaign});
 }catch(e){
  if(reservation)await db.from('rv258_meta_submissions').update({state:'uncertain'}).eq('id',reservation);
  return json({error:(e instanceof PublicError?e.message:'Request could not be completed. Check the account connection and Meta.')+(reservation?' A submission was recorded; inspect history and Meta before trying again.':'')},400);
 }
});
