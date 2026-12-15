import {permit184FRequest} from './rv-clerk-workspace-184f';
import {PILOT_UUID} from './rv-clerk-workspace-184c';
// Browser transport guard only. Supabase RLS and grants remain authoritative.
const reads=new Set(['rv_meta_connections','rv_meta_assets','ddf_connections','ddf_listings','ddf_listing_agents','marketing_automation_preferences','property_social_events','marketing_sender_preferences','marketing_email_campaigns','meta_ad_plans','buyer_saved_searches']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str=(x:unknown,n:number)=>typeof x==='string'&&x.length<=n;
const nullableId=(x:unknown)=>x===null||typeof x==='string'&&uuid.test(x);
const exact=(o:Record<string,unknown>,fields:string[])=>Object.keys(o).length===fields.length&&fields.every(k=>Object.prototype.hasOwnProperty.call(o,k));
const one=(q:URLSearchParams,k:string,v:string)=>q.getAll(k).length===1&&q.get(k)===v;
const adFields='campaign_name campaign_type property_id headline description area daily_budget planned_start planned_end status campaign_goal destination_url creative_draft_id call_to_action placements lead_form_name plan_notes meta_connection_id meta_ad_account_id meta_page_id meta_instagram_id special_ad_category'.split(' ');
export function permit184GRequest(base:string,url:string,method:string,writes:boolean,body?:unknown):boolean{
 if(permit184FRequest(base,url,method,writes,body))return true;
 try{
  const u=new URL(url),b=new URL(base),verb=method.toUpperCase();
  if(b.protocol!=='https:'||u.origin!==b.origin||u.username||u.password||u.hash)return false;
  const m=/^\/rest\/v1\/([a-z_]+)$/.exec(u.pathname);if(!m)return false;
  const t=m[1],q=u.searchParams;
  if(verb==='GET'||verb==='HEAD')return reads.has(t);
  if(!writes||!['POST','PATCH'].includes(verb)||typeof body!=='string'||body.length>100000)return false;
  const row=JSON.parse(body);if(!row||typeof row!=='object'||Array.isArray(row))return false;
  if(t==='brand_kits'||t==='marketing_automation_preferences'){
   if(verb!=='POST'||row.user_id!==PILOT_UUID||!one(q,'on_conflict','user_id')||[...q.keys()].some(k=>!['on_conflict','select'].includes(k)))return false;
   if(t==='brand_kits')return exact(row,['user_id','name','website','color'])&&str(row.name,60)&&!!row.name.trim()&&str(row.website,80)&&/^#[0-9a-f]{6}$/i.test(row.color);
   return exact(row,['user_id','new_listing_drafts','sold_drafts','future_meta_autopost','future_email_alerts'])&&typeof row.new_listing_drafts==='boolean'&&typeof row.sold_drafts==='boolean'&&row.future_meta_autopost===false&&row.future_email_alerts===false;
  }
  if(t!=='marketing_email_campaigns'&&t!=='meta_ad_plans')return false;
  const email=t==='marketing_email_campaigns',fields=email?['name','subject','body','property_id','status','planned_at']:adFields;
  if(verb==='POST'){
   if(row.user_id!==PILOT_UUID||!exact(row,[...fields,'user_id'])||[...q.keys()].some(k=>k!=='select'))return false;
  }else{
   if(!exact(row,fields)||!one(q,'user_id','eq.'+PILOT_UUID)||!one(q,'status','eq.Draft')||q.getAll('id').length!==1||!/^eq\./.test(q.get('id')||'')||!uuid.test((q.get('id')||'').slice(3))||[...q.keys()].some(k=>!['id','user_id','status','select',...(email?['planned_at']:[])].includes(k))||email&&!one(q,'planned_at','is.null'))return false;
  }
  if(row.status!=='Draft'||!nullableId(row.property_id))return false;
  if(email)return row.planned_at===null&&str(row.name,140)&&!!row.name.trim()&&str(row.subject,250)&&!!row.subject.trim()&&str(row.body,10000)&&!!row.body.trim();
  return row.special_ad_category==='HOUSING'&&str(row.campaign_name,140)&&!!row.campaign_name.trim()&&['Just listed','Just sold','Open house','Price reduction','Buyer leads','Seller leads'].includes(row.campaign_type)&&['website_visits','instant_leads'].includes(row.campaign_goal)&&typeof row.daily_budget==='number'&&Number.isFinite(row.daily_budget)&&row.daily_budget>0&&['headline','description','area','lead_form_name','plan_notes','destination_url'].every(k=>str(row[k],k==='headline'?255:k==='area'?100:k==='lead_form_name'?160:k==='destination_url'?1500:4000))&&['planned_start','planned_end'].every(k=>row[k]===null||typeof row[k]==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row[k]))&&['creative_draft_id','meta_connection_id','meta_ad_account_id','meta_page_id','meta_instagram_id'].every(k=>nullableId(row[k]))&&['LEARN_MORE','CONTACT_US','BOOK_NOW','SIGN_UP'].includes(row.call_to_action)&&Array.isArray(row.placements)&&row.placements.length>=1&&row.placements.length<=2&&row.placements.every((x:unknown)=>x==='Facebook'||x==='Instagram')&&(row.destination_url===''||new URL(row.destination_url).protocol==='https:');
 }catch{return false;}
}
export function workspaceFetch184G(base:string,writes:boolean,isActive:()=>boolean,transport:typeof fetch=fetch):typeof fetch{
 return async(input,init)=>{if(!isActive())throw new Error('PILOT_SESSION_CLOSED');const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;const method=init?.method??(input instanceof Request?input.method:'GET');if(!permit184GRequest(base,url,method,writes,init?.body))throw new Error('PILOT_ACTION_NOT_ENABLED');return transport(input,{...init,cache:'no-store',redirect:'error',signal:init?.signal??AbortSignal.timeout(12000)});};
}
