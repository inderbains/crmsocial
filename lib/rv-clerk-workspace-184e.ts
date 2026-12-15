import {permitWorkspaceRequest} from './rv-clerk-workspace-184d';
import {PILOT_UUID} from './rv-clerk-workspace-184c';
// Additional narrowly scoped UI transport controls. RLS is authoritative.
const EXTRA_READ=new Set(['rv_personal_appearance','office_appearance','property_engagement','property_showing_requests','buyer_saved_searches','office_agents','agent_personal_dates','rv_transaction_notifications','rv_agent_dashboard_preferences','rv_brokerage_dashboard_preferences']);
const DRAFT_FIELDS=new Set(['template','title','caption','platform','date','photo','listingId','listingAddress','listingPrice','beds','baths','propertyArea','agentName','agentPhone','agentEmail','brokerageName','format','accentColor','callToAction','subheading','agentPhoto','brokerageLogo','showAgent','showPrice','photoGallery','photoSource','channels','scheduleStatus','scheduleTimezone']);
export function permit184ERequest(base:string,url:string,method:string,writes:boolean,body?:unknown):boolean {
 if(permitWorkspaceRequest(base,url,method,writes))return true;
 try{
  const expected=new URL(base),u=new URL(url),verb=method.toUpperCase();
  if(expected.protocol!=='https:'||u.origin!==expected.origin||u.username||u.password||u.hash)return false;
  if(u.pathname==='/rest/v1/rpc/rv_brokerage_sales_leaderboard'&&verb==='POST'&&typeof body==='string'){const b=JSON.parse(body);return b&&Object.keys(b).length===2&&['month','year'].includes(b.p_period)&&['sales','volume'].includes(b.p_sort);}
  const route=/^\/rest\/v1\/([a-z_]+)$/.exec(u.pathname);if(!route)return false;
  if(EXTRA_READ.has(route[1]))return verb==='GET'||verb==='HEAD';
  if(route[1]!=='social_drafts'||!writes||!['POST','PATCH'].includes(verb)||typeof body!=='string')return false;
  const row=JSON.parse(body);if(!row||typeof row!=='object'||Array.isArray(row))return false;
  const p=row.payload;if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).some(k=>!DRAFT_FIELDS.has(k))||p.date!==''||p.scheduleStatus!=='draft'||!Array.isArray(p.channels)||p.channels.length!==0||typeof p.title!=='string'||!p.title.trim())return false;
  if(verb==='POST')return row.user_id===PILOT_UUID&&Object.keys(row).every(k=>k==='user_id'||k==='payload');
  const q=u.searchParams;
  return Object.keys(row).length===1&&q.getAll('user_id').length===1&&q.get('user_id')==='eq.'+PILOT_UUID&&q.getAll('payload->>date').length===1&&q.get('payload->>date')==='eq.'&&q.getAll('payload->>scheduleStatus').length===1&&q.get('payload->>scheduleStatus')==='eq.draft'&&q.getAll('id').length===1&&/^eq\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q.get('id')||'');
 }catch{return false;}
}
export function workspaceFetch184E(base:string,writes:boolean,isActive:()=>boolean,transport:typeof fetch=fetch):typeof fetch{
 return async(input,init)=>{if(!isActive())throw new Error('PILOT_SESSION_CLOSED');const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;const method=init?.method??(input instanceof Request?input.method:'GET');if(!permit184ERequest(base,url,method,writes,init?.body))throw new Error('PILOT_ACTION_NOT_ENABLED');return transport(input,{...init,cache:'no-store',redirect:'error',signal:init?.signal??AbortSignal.timeout(12000)});};
}
