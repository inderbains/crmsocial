import {receivingRecords,prepareReceiving,approveReceiving,ReceivingSetupError} from '@/lib/rv-receiving-settings-182n';
import {actor,db,random} from '@/lib/rv-mail-server';
import {configureCustomSender,disableCustomSender} from '@/lib/rv-custom-domain-182k';
import {Resolver} from 'node:dns/promises';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(v:object,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const domainOK=(s:string)=>s.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(s)&&s!=='realvolt.ca'&&!s.endsWith('.realvolt.ca');
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
async function context(req:Request){
 const u=await actor(req),s=db();
 const m=await s.from('brokerage_members').select('brokerage_id').eq('user_id',u.id).eq('role','admin');
 if(m.error||m.data?.length!==1)throw new Error('Single authorized brokerage required');
 const id=String(m.data[0].brokerage_id);
 if(!uuid.test(id))throw new Error('Brokerage unavailable');
 const check=async()=>{const r=await s.rpc('rv147_admin',{p_user:u.id,p_brokerage:id});if(r.error||r.data!==true)throw new Error('Brokerage access denied');};
 await check();return {u,s,id,check};
}
async function provider(path:string,method='GET',body?:object){
 const key=process.env.RV_RESEND_MANAGEMENT_API_KEY;if(!key?.startsWith('re_'))throw new Error('Domain management key missing');
 const r=await fetch('https://api.resend.com'+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok)throw new Error('Resend domain operation failed');return await r.json();
}
async function owns(domain:string,token:string){try{const resolver=new Resolver({timeout:3000,tries:2});const records=await resolver.resolveTxt('_realvolt-verify.'+domain+'.');return records.some(row=>row.join('')===token);}catch{return false;}}
async function remote(id:string,domain:string){if(!uuid.test(id))throw new Error('Invalid provider reference');const p=await provider('/domains/'+id);if(p.id!==id||p.name!==domain||!['enabled','disabled'].includes(p.capabilities?.receiving)||p.capabilities?.sending!=='enabled')throw new Error('Unexpected provider domain');return p;}
function publicRecords(p:any,domain:string){return (Array.isArray(p.records)?p.records:[]).filter((r:any)=>['TXT','CNAME','MX'].includes(r.type)&&typeof r.name==='string'&&typeof r.value==='string'&&r.name!=='@'&&r.name!==domain&&r.name!==domain+'.'&&r.record!=='Receiving').map((r:any)=>({type:r.type,name:r.name,value:r.value,ttl:r.ttl,priority:r.priority,status:r.status}));}
export async function GET(req:Request){try{const {s,id}=await context(req);const x=await s.from('rv182f_domains').select('*').eq('brokerage_id',id).maybeSingle();if(x.error)return reply({error:'Domain registry unavailable'},503);const d=x.data;const c=await s.from('rv182k_custom_senders').select('email,status,enabled').eq('brokerage_id',id).maybeSingle();if(c.error)return reply({error:'Custom sender registry unavailable'},503);if(!d)return reply({enabled:true,domain:null});if(!d.provider_id)return reply({enabled:true,domain:d.domain,state:d.state,token:d.ownership_token,records:[]});let p;try{p=await remote(d.provider_id,d.domain);}catch{return reply({enabled:true,domain:d.domain,state:'registered',token:d.ownership_token,records:[],providerStatus:'Verification unavailable',custom:c.data});}return reply({enabled:true,domain:d.domain,state:p.status==='verified'?'verified':'registered',token:d.ownership_token,records:publicRecords(p,d.domain),providerStatus:p.status,custom:c.data,receiving:await receivingRecords(d)});}catch{return reply({enabled:false,error:'Domain settings unavailable or not authorized'},403);}}
export async function POST(req:Request){try{
 const {u,s,id,check}=await context(req);const raw=await req.text();if(raw.length>2048)return reply({error:'Request too large'},413);const b=JSON.parse(raw);const limit=await s.rpc('rv_mail_connection_attempt',{p_user:u.id});if(limit.error)return reply({error:'Request limit reached'},429);
 const current=await s.from('rv182f_domains').select('*').eq('brokerage_id',id).maybeSingle();if(current.error)throw new Error('Registry unavailable');const d=current.data;
 if(b.action==='begin'){const domain=String(b.domain||'').trim().toLowerCase();if(d||!domainOK(domain))return reply({error:'Enter a valid unused domain; only one domain per brokerage'},400);await check();const saved=await s.from('rv182f_domains').insert({brokerage_id:id,domain,ownership_token:'rv-'+random()});if(saved.error)return reply({error:'Domain unavailable or already registered'},409);return reply({ok:true});}
 if(!d)return reply({error:'Add a domain first'},400);
 if(b.action==='prepareReceiving'||b.action==='approveReceiving'){
  await check();if(b.confirm!==true||d.state!=='verified'||!d.provider_id)return reply({error:'Verify the sending domain and confirm receiving setup first.'},409);
  const custom=await s.from('rv182k_custom_senders').select('status,provider_id').eq('brokerage_id',id).single();if(custom.error||custom.data?.status!=='ready'||custom.data.provider_id!==d.provider_id)return reply({error:'Create the office custom address before activating incoming mail.'},409);
  if(b.action==='prepareReceiving'){await prepareReceiving(d);return reply({ok:true});}return reply({ok:true,approved:await approveReceiving(u.id,id,d)});
 }
 if(b.action==='activateSender'){await check();await configureCustomSender(u.id,id,String(b.local||'').trim().toLowerCase());return reply({ok:true});}
 if(b.action==='disableSender'){await check();await disableCustomSender(u.id,id);return reply({ok:true});}
 if(b.action==='register'){
  if(d.state!=='ownership_pending'||d.provider_id)return reply({error:'Domain already registered or requires platform review'},409);
  if(!process.env.RV_RESEND_MANAGEMENT_API_KEY?.startsWith('re_'))return reply({error:'Management API key not configured'},503);
  if(!await owns(d.domain,d.ownership_token))return reply({error:'Ownership TXT record not found yet'},400);
  await check();const lock=await s.from('rv182f_domains').update({state:'creating'}).eq('brokerage_id',id).eq('state','ownership_pending').select('domain').maybeSingle();if(lock.error||!lock.data)return reply({error:'Registration already in progress'},409);
  // Never attach an existing Resend domain by name. An ambiguous create requires manual reconciliation.
  try{const p=await provider('/domains','POST',{name:d.domain,region:'us-east-1',capabilities:{sending:'enabled',receiving:'disabled'}});if(!uuid.test(String(p.id))||p.name!==d.domain)throw new Error('Provider mismatch');const saved=await s.from('rv182f_domains').update({provider_id:p.id,state:'registered'}).eq('brokerage_id',id).eq('state','creating').select('domain').maybeSingle();if(saved.error||!saved.data)throw new Error('Registry save failed');return reply({ok:true});}catch{await s.from('rv182f_domains').update({state:'review_required'}).eq('brokerage_id',id).eq('state','creating');return reply({error:'Registration requires platform review. Do not retry in Resend until reconciled.'},502);}
 }
 if(b.action==='verify'&&d.provider_id){if(!await owns(d.domain,d.ownership_token))return reply({error:'Ownership TXT record missing'},400);await check();await remote(d.provider_id,d.domain);await provider('/domains/'+d.provider_id+'/verify','POST');const p=await remote(d.provider_id,d.domain);const saved=await s.from('rv182f_domains').update({state:p.status==='verified'?'verified':'registered'}).eq('brokerage_id',id).eq('provider_id',d.provider_id);if(saved.error)throw new Error('Status save failed');return reply({ok:true});}
 return reply({error:'Unsupported operation'},400);
 }catch(e){if(e instanceof ReceivingSetupError)return reply({error:e.message},409);return reply({error:'Domain operation unavailable. Verify configuration and authorization.'},400);}}



