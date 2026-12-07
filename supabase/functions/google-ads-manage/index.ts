import {createClient} from 'npm:@supabase/supabase-js@2';
import {readKey,sealToken,openToken} from './token-crypto.mjs';
const env=(n:string)=>Deno.env.get(n)||'';
const base=env('SUPABASE_URL'), app=env('APP_URL'), id=env('GOOGLE_ADS_CLIENT_ID'), secret=env('GOOGLE_ADS_CLIENT_SECRET');
const db=createClient(base,env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
const origin=app?new URL(app).origin:'null';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin','Content-Type':'application/json'};
const json=(d:unknown,status=200)=>new Response(JSON.stringify(d),{status,headers:cors});
const context=(uid:string)=>`rv164:google-ads:${uid}`;
async function active(uid:string){const {data,error}=await db.auth.admin.getUserById(uid);if(error||!data.user?.email_confirmed_at||new Date(data.user.banned_until||0).getTime()>Date.now())return false;const r=await db.from('office_agents').select('user_id').eq('user_id',uid).eq('status','Inactive').limit(1);if(r.error)throw Error('Account status unavailable');return !r.data?.length;}
async function token(params:Record<string,string>){const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:id,client_secret:secret,...params}),signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok||!d.access_token)throw Error(d.error==='invalid_grant'?'Google authorization expired or revoked. Reconnect Google Ads.':`Google token request failed (${r.status})`);return d;}
const version=env('GOOGLE_ADS_API_VERSION')||'v26';
type AdsDiagnostic={http_status:number|null;status:string;codes:string[];api_version:string};
class AdsFailure extends Error { constructor(public diagnostic:AdsDiagnostic){super(`Google Ads API ${diagnostic.http_status??'network'} ${diagnostic.status}`);} }
const safeCode=(v:unknown)=>typeof v==='string'&&/^[A-Z][A-Z0-9_]{0,99}$/.test(v)?v:null;
function diagnostic(d:any,http:number):AdsDiagnostic {const codes=new Set<string>();for(const detail of Array.isArray(d?.error?.details)?d.error.details:[]){for(const err of Array.isArray(detail?.errors)?detail.errors:[]){for(const value of Object.values(err?.errorCode||{})){const code=safeCode(value);if(code)codes.add(code);}}}return {http_status:http,status:safeCode(d?.error?.status)||'HTTP_ERROR',codes:[...codes].slice(0,10),api_version:version};}
async function ads(path:string,access:string,payload:Record<string,unknown>|undefined=undefined){const r=await fetch(`https://googleads.googleapis.com/${version}/${path}`,{method:payload?'POST':'GET',headers:{Authorization:`Bearer ${access}`,'Content-Type':'application/json'},...(payload?{body:JSON.stringify(payload)}:{}),signal:AbortSignal.timeout(15000)});const d=await r.json().catch(()=>null);if(!r.ok)throw new AdsFailure(diagnostic(d,r.status));if(!d)throw new AdsFailure({http_status:r.status,status:'INVALID_RESPONSE',codes:[],api_version:version});return d;}
Deno.serve(async req=>{try{
 if(!app||!id||!secret||!/^v\d+$/.test(version))return json({error:'Google Ads configuration incomplete'},503);
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return json({error:'Method not allowed'},405);
 if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return json({error:'Origin not allowed'},403);
 const jwt=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!jwt)return json({error:'Sign in required'},401);
 const {data,error}=await db.auth.getUser(jwt);if(error||!data.user)return json({error:'Sign in required'},401);
 const uid=data.user.id;if(!await active(uid))return json({error:'Active account required'},403);
 const b=await req.json();if(!['list','pause'].includes(b.action))return json({error:'Unsupported action'},400);
 const r=await db.from('rv164_google_connections').select('refresh_envelope,accounts,default_customer_id').eq('user_id',uid).maybeSingle();
 if(r.error||!r.data)return json({error:'Connect Google Ads first'},400);
 const c=r.data.default_customer_id; if(typeof c!=='string'||!/^\d{10}$/.test(c)||!Array.isArray(r.data.accounts)||!r.data.accounts.some((a:any)=>a.customer_id===c&&a.manager===false&&a.status==='ENABLED'))return json({error:'Select an enabled default advertising account first'},409);
 const key=await readKey(env('RV_GOOGLE_ADS_TOKEN_KEY'));const t=await token({grant_type:'refresh_token',refresh_token:await openToken(key,r.data.refresh_envelope,context(uid))});
 const access=t.access_token;const path=`customers/${c}/googleAds:search`;
 const live=await ads(path,access,{query:'SELECT customer.id, customer.manager, customer.status, customer.currency_code FROM customer LIMIT 1'});const customer=live.results?.[0]?.customer;
 if(!customer||String(customer.id)!==c||customer.manager||customer.status!=='ENABLED')return json({error:'Google account not enabled for management'},409);
 if(b.action==='pause'){
  if(b.confirm!==true||typeof b.campaign_id!=='string'||!/^\d{1,20}$/.test(b.campaign_id))return json({error:'Explicit pause confirmation required'},400);
  const found=await ads(path,access,{query:`SELECT campaign.id, campaign.status FROM campaign WHERE campaign.id = ${b.campaign_id} LIMIT 1`});
  const campaign=found.results?.[0]?.campaign;if(!campaign||String(campaign.id)!==b.campaign_id||!['ENABLED','PAUSED'].includes(campaign.status))return json({error:'Campaign unavailable'},404);
  if(campaign.status==='PAUSED')return json({paused:true});
  const current=await db.from('rv164_google_connections').select('default_customer_id').eq('user_id',uid).eq('refresh_envelope',r.data.refresh_envelope).maybeSingle();if(current.error||current.data?.default_customer_id!==c||!await active(uid))return json({error:'Connection changed; refresh and retry'},409);
  await ads(`customers/${c}/campaigns:mutate`,access,{operations:[{update:{resourceName:`customers/${c}/campaigns/${b.campaign_id}`,status:'PAUSED'},updateMask:'status'}]});return json({paused:true});
 }
 const q='SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign_budget.amount_micros, campaign_budget.explicitly_shared FROM campaign WHERE campaign.status != REMOVED ORDER BY campaign.id LIMIT 200';
 const result=await ads(path,access,{query:q});const metrics=await ads(path,access,{query:'SELECT campaign.id, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions FROM campaign WHERE segments.date DURING LAST_30_DAYS AND campaign.status != REMOVED ORDER BY campaign.id LIMIT 200'});
 const byId=new Map((metrics.results||[]).map((x:any)=>[String(x.campaign.id),x.metrics]));
 return json({customer_id:c,currency:customer.currencyCode,campaigns:(result.results||[]).map((x:any)=>({id:String(x.campaign.id),name:x.campaign.name,status:x.campaign.status,channel:x.campaign.advertisingChannelType,budget:x.campaignBudget?.amountMicros??null,shared:!!x.campaignBudget?.explicitlyShared,metrics:byId.get(String(x.campaign.id))??null})),limited:(result.results||[]).length>=200||(metrics.results||[]).length>=200});
 }catch(e){if(e instanceof AdsFailure)return json({error:'Google Ads request failed',diagnostic:e.diagnostic},400);return json({error:'Google Ads management request failed; check account authorization and configuration'},400);}});
