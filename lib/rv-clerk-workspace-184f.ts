import {permit184ERequest} from './rv-clerk-workspace-184e';
import {PILOT_UUID} from './rv-clerk-workspace-184c';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one=(q:URLSearchParams,k:string,v:string)=>q.getAll(k).length===1&&q.get(k)===v;
const only=(o:Record<string,unknown>,fields:string[])=>Object.keys(o).length>0&&Object.keys(o).every(k=>fields.includes(k));
const obj=(o:unknown):o is Record<string,unknown>=>!!o&&typeof o==='object'&&!Array.isArray(o);
const text=(x:unknown,max:number)=>typeof x==='string'&&x.length<=max;
const propFields='title address city price beds baths area description status videoUrl virtualTourUrl floorPlanUrl photos agent email phone brokerage accent'.split(' ');
const houseFields='auto_thank_you user_id property_id title address city starts_at ends_at timezone status agent_name agent_email agent_phone brokerage_name poster_template'.split(' ');
// This browser filter is a pilot safety belt, not an authorization boundary.
export function permit184FRequest(base:string,url:string,method:string,writes:boolean,body?:unknown):boolean{
 if(permit184ERequest(base,url,method,writes,body))return true;
 if(!writes)return false;
 try{
  const u=new URL(url),b=new URL(base),verb=method.toUpperCase();
  if(b.protocol!=='https:'||u.origin!==b.origin||u.username||u.password||u.hash)return false;
  const m=/^\/rest\/v1\/([a-z_]+)$/.exec(u.pathname);if(!m)return false;
  const table=m[1],q=u.searchParams;
  if(!['POST','PATCH','DELETE'].includes(verb))return false;
  if([...q.keys()].some(k=>!['id','user_id','select','published','status','auto_thank_you','on_conflict'].includes(k)))return false;
  const existing=one(q,'user_id','eq.'+PILOT_UUID)&&q.getAll('id').length===1&&uuid.test((q.get('id')||'').replace(/^eq\./,''))&&(q.get('id')||'').startsWith('eq.');
  if(verb==='DELETE')return table==='agent_personal_dates'&&existing&&[...q.keys()].every(k=>['user_id','id','select'].includes(k));
  if(typeof body!=='string'||body.length>20_000_000)return false;
  const row=JSON.parse(body);if(!obj(row))return false;
  const insert=verb==='POST';if(insert){if(row.user_id!==PILOT_UUID||q.has('id')||q.has('user_id'))return false;}else if(!existing||('user_id'in row&&row.user_id!==PILOT_UUID))return false;
  if(table==='agent_personal_dates')return only(row,['user_id','title','event_date','notes','completed'])&&(!insert||typeof row.title==='string'&&typeof row.event_date==='string')&&(!('title'in row)||text(row.title,200))&&(!('event_date'in row)||typeof row.event_date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.event_date))&&(!('notes'in row)||text(row.notes,4000))&&(!('completed'in row)||typeof row.completed==='boolean');
  if(table==='rv_agent_dashboard_preferences')return insert&&only(row,['user_id','motivation_quote','monthly_sales_goal','updated_at'])&&one(q,'on_conflict','user_id')&&text(row.motivation_quote,240)&&typeof row.monthly_sales_goal==='number'&&Number.isInteger(row.monthly_sales_goal)&&row.monthly_sales_goal>=1&&row.monthly_sales_goal<=10000&&typeof row.updated_at==='string';
  if(table==='property_pages')return row.published===false&&only(row,['user_id','published','payload'])&&obj(row.payload)&&only(row.payload,propFields)&&Array.isArray(row.payload.photos)&&row.payload.photos.length<=8&&row.payload.photos.every(x=>typeof x==='string'&&x.length<=5_000_000)&&Object.entries(row.payload).every(([k,v])=>k==='photos'||text(v,20000))&&(!insert?one(q,'published','eq.false'):true);
  if(table==='open_house_events')return row.status==='draft'&&row.auto_thank_you===false&&row.user_id===PILOT_UUID&&only(row,houseFields)&&houseFields.every(k=>k in row)&&Object.entries(row).every(([k,v])=>k==='auto_thank_you'||k==='property_id'&&(v===null||typeof v==='string'&&uuid.test(v))||text(v,1000))&&(!insert?one(q,'status','eq.draft')&&one(q,'auto_thank_you','eq.false'):true);
  return false;
 }catch{return false;}
}
export function workspaceFetch184F(base:string,writes:boolean,isActive:()=>boolean,transport:typeof fetch=fetch):typeof fetch{
 return async(input,init)=>{if(!isActive())throw new Error('PILOT_SESSION_CLOSED');const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;const method=init?.method??(input instanceof Request?input.method:'GET');if(!permit184FRequest(base,url,method,writes,init?.body))throw new Error('PILOT_ACTION_NOT_ENABLED');return transport(input,{...init,cache:'no-store',redirect:'error',signal:init?.signal??AbortSignal.timeout(12000)});};
}
