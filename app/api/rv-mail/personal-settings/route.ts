import {receivingRecords,prepareReceiving,approveReceiving} from '@/lib/rv-receiving-settings-182n';
import {actor,db,random,seal,unseal,emailOK} from '@/lib/rv-mail-server';
import {personalSender} from '@/lib/rv-managed-mail-182f';
import {customAddress,domainProvider,verifiedDomain} from '@/lib/rv-custom-domain-182k';
import {deliverResend} from '@/lib/rv-resend-server';
import {Resolver} from 'node:dns/promises';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(v:object,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
const table='rv182k2_personal_domains';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const domainOK=(v:string)=>v.length<=253&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v)&&v!=='realvolt.ca'&&!v.endsWith('.realvolt.ca');
type Domain={user_id:string;domain:string;ownership_token:string;provider_id:string|null;state:string;email:string|null;key_id:string|null;key_ciphertext:string|null;sender_state:string;enabled:boolean};
async function context(req:Request){
 const u=await actor(req),s=db();const identity=await personalSender(u.id);
 const check=async()=>{await personalSender(u.id);const m=await s.from('brokerage_members').select('user_id').eq('user_id',u.id).limit(1);if(m.error)throw new Error('Membership check unavailable');return m.data?.length===0;};
 return {u,s,identity,check,independent:await check()};
}
async function owns(d:Domain){try{const resolver=new Resolver({timeout:3000,tries:2});return (await resolver.resolveTxt('_realvolt-verify.'+d.domain+'.')).some(r=>r.join('')===d.ownership_token);}catch{return false;}}
async function remote(d:Domain){if(!d.provider_id||!uuid.test(d.provider_id))throw new Error('Provider reference unavailable');const p=await domainProvider('/domains/'+d.provider_id);if(p.id!==d.provider_id||p.name!==d.domain||p.capabilities?.sending!=='enabled'||!['enabled','disabled'].includes(p.capabilities?.receiving))throw new Error('Provider domain mismatch');return p;}
async function verify(d:Domain){if(!d.provider_id)throw new Error('Connect your domain first');await verifiedDomain({...d,provider_id:d.provider_id,brokerage_id:d.user_id});}
const aad=(d:Domain,email:string)=>'rv182k2:'+d.user_id+':'+d.provider_id+':'+email;
export async function GET(req:Request){try{
 const {u,s,identity,independent}=await context(req);
 const q=await s.from(table).select('user_id,domain,ownership_token,provider_id,state,email,sender_state,enabled').eq('user_id',u.id).maybeSingle();if(q.error)throw new Error('Settings storage unavailable');
 const d=q.data as Domain|null;let records:object[]=[];let providerStatus='';
 const agentDomain=independent?null:await s.rpc('rv235_agent_domain_settings',{p_user:u.id});if(agentDomain?.error)throw new Error('Agent address settings unavailable');
 if(independent&&d?.provider_id){try{const p=await remote(d);providerStatus=String(p.status);records=(Array.isArray(p.records)?p.records:[]).filter((r:any)=>['TXT','CNAME','MX'].includes(r.type)&&typeof r.name==='string'&&typeof r.value==='string'&&r.name!=='@'&&r.name!==d.domain&&r.name!==d.domain+'.'&&r.record!=='Receiving').map((r:any)=>({type:r.type,name:r.name,value:r.value,status:r.status,ttl:r.ttl,priority:r.priority}));}catch{providerStatus='Verification unavailable';}}
 return reply({identity,independent,agentDomain:agentDomain?.data??null,canChoose:identity.email==='agent-'+u.id.replace(/-/g,'')+'@realvolt.ca',domain:independent&&d?{domain:d.domain,token:d.ownership_token,state:d.state,email:d.email,senderState:d.sender_state,enabled:d.enabled,records,providerStatus,receiving:d.provider_id?await receivingRecords({...d,brokerage_id:d.user_id,provider_id:d.provider_id}):null}:null});
 }catch{return reply({error:'Personal email settings unavailable'},403);}}
export async function POST(req:Request){try{
 const {u,s,identity,check}=await context(req);const raw=await req.text();if(raw.length>2048)return reply({error:'Request too large'},413);const b=JSON.parse(raw);
 const limit=await s.rpc('rv_mail_connection_attempt',{p_user:u.id});if(limit.error)return reply({error:'Request limit reached'},429);
 if(b.action==='profile'){
  const name=String(b.name||'').trim();const local=b.local==null?null:String(b.local).trim().toLowerCase();const r=await s.rpc('rv182k2_profile',{p_user:u.id,p_local:local,p_name:name});if(r.error)throw new Error('Address unavailable, reserved, already used or invalid display name');return reply({ok:true});
 }
 if(b.action==='enableBrokerageAddress'||b.action==='disableBrokerageAddress'){
  const m=await s.from('brokerage_members').select('brokerage_id').eq('user_id',u.id).maybeSingle();
  if(m.error||!m.data)throw new Error('Active brokerage membership required');
  const enabled=b.action==='enableBrokerageAddress';
  if(enabled){
   const cfg=await s.rpc('rv235_agent_domain_settings',{p_user:u.id});
   if(cfg.error||!cfg.data?.ready||!cfg.data?.email)throw new Error('Ask your brokerage administrator to assign your address first');
   const domain=await s.from('rv182f_domains').select('brokerage_id,domain,provider_id,ownership_token,state').eq('brokerage_id',m.data.brokerage_id).eq('state','verified').maybeSingle();
   if(domain.error||!domain.data?.provider_id)throw new Error('Brokerage domain unavailable');
   await verifiedDomain(domain.data as Parameters<typeof verifiedDomain>[0]);
  }
  const result=await s.rpc('rv235_toggle_agent_mailbox',{p_user:u.id,p_enabled:enabled});
  if(result.error||result.data!==true)throw new Error('Agent address unavailable; refresh settings');
  return reply({ok:true});
 }
 if(!await check())return reply({error:'Personal custom domains are for independent accounts; brokerage domains are managed separately'},403);
 const q=await s.from(table).select('*').eq('user_id',u.id).maybeSingle();if(q.error)throw new Error('Domain registry unavailable');const d=q.data as Domain|null;
 if(b.action==='begin'){
  const domain=String(b.domain||'').trim().toLowerCase();if(d||!domainOK(domain))throw new Error('Enter a valid unused domain');
  const r=await s.from(table).insert({user_id:u.id,domain,ownership_token:'rv-'+random()});if(r.error)throw new Error('Domain unavailable or already assigned');return reply({ok:true});
 }
 if(!d)throw new Error('Connect your domain first');
 if(b.action==='prepareReceiving'||b.action==='approveReceiving'){
  if(b.confirm!==true||d.state!=='verified'||!d.provider_id||d.sender_state!=='ready'||!await check())throw new Error('Create and verify your custom mailbox first');
  const domain={...d,brokerage_id:d.user_id,provider_id:d.provider_id};
  if(b.action==='prepareReceiving'){await prepareReceiving(domain);return reply({ok:true});}return reply({ok:true,approved:await approveReceiving(u.id,null,domain)});
 }
 if(b.action==='register'){
  if(d.state!=='ownership_pending'||d.provider_id||!await owns(d))throw new Error('Add the ownership TXT record first, or contact support if registration is already in progress');
  if(!process.env.RV_RESEND_MANAGEMENT_API_KEY?.startsWith('re_'))throw new Error('Platform domain management key not configured');
  const lock=await s.from(table).update({state:'creating'}).eq('user_id',u.id).eq('state','ownership_pending').select('domain').maybeSingle();if(lock.error||!lock.data)throw new Error('Registration already in progress');
  try{if(!await check())throw new Error('Access changed');const p=await domainProvider('/domains','POST',{name:d.domain,region:'us-east-1',capabilities:{sending:'enabled',receiving:'disabled'}});if(!uuid.test(String(p.id))||p.name!==d.domain)throw new Error('Provider mismatch');const save=await s.from(table).update({provider_id:p.id,state:'registered'}).eq('user_id',u.id).eq('state','creating').select('domain').single();if(save.error||!save.data)throw new Error('Registry save unavailable');}catch{await s.from(table).update({state:'review_required'}).eq('user_id',u.id).eq('state','creating');throw new Error('Domain registration requires platform review before retrying');}return reply({ok:true});
 }
 if(b.action==='verify'){
  if(!d.provider_id||!await owns(d))throw new Error('Ownership TXT record missing');await remote(d);await domainProvider('/domains/'+d.provider_id+'/verify','POST');const p=await remote(d);const r=await s.from(table).update({state:p.status==='verified'?'verified':'registered'}).eq('user_id',u.id).eq('provider_id',d.provider_id);if(r.error)throw new Error('Verification status unavailable');return reply({ok:true});
 }
 if(b.action==='disable'){
  const r=await s.from(table).update({enabled:false}).eq('user_id',u.id).eq('sender_state','ready').select('email').single();if(r.error||!r.data)throw new Error('Custom address unavailable');return reply({ok:true});
 }
 if(b.action==='activate'){
  const email=customAddress(String(b.local||'').trim().toLowerCase(),d.domain);await verify(d);
  if(d.sender_state==='ready'){
   if(d.email!==email||!d.key_ciphertext||!unseal(d.key_ciphertext,aad(d,email)).startsWith('re_'))throw new Error('Changing a configured custom address requires platform review');
   const r=await s.from(table).update({enabled:true,state:'verified'}).eq('user_id',u.id).eq('sender_state','ready').select('email').single();if(r.error||!r.data)throw new Error('Activation unavailable');return reply({ok:true});
  }
  if(d.sender_state!=='none')throw new Error('Sender setup requires platform review');seal('configuration-check',aad(d,email));
  const lock=await s.from(table).update({sender_state:'creating',email}).eq('user_id',u.id).eq('sender_state','none').select('email').single();if(lock.error||!lock.data)throw new Error('Sender setup already in progress');
  let keyId='';try{if(!await check())throw new Error('Access changed');await verify(d);const k=await domainProvider('/api-keys','POST',{name:'RealVolt personal '+u.id,permission:'sending_access',domain_id:d.provider_id});if(uuid.test(String(k.id)))keyId=String(k.id);if(!keyId||typeof k.token!=='string'||!k.token.startsWith('re_'))throw new Error('Invalid key');const encrypted=seal(k.token,aad(d,email));const r=await s.from(table).update({key_id:keyId,key_ciphertext:encrypted,sender_state:'ready',state:'verified',enabled:true}).eq('user_id',u.id).eq('sender_state','creating').select('email').single();if(r.error||!r.data)throw new Error('Credential save uncertain');}catch{await s.from(table).update({sender_state:'review_required',enabled:false,...(keyId?{key_id:keyId}:{})}).eq('user_id',u.id).eq('sender_state','creating');throw new Error('Custom sender setup requires platform review before retrying');}return reply({ok:true});
 }
 if(b.action==='test'){
  if(!d.enabled||d.sender_state!=='ready'||!d.email||!d.key_ciphertext||!u.email||!emailOK(u.email))throw new Error('Activate a custom sender first');await verify(d);
  if(!await check())throw new Error('Access changed');const key=unseal(d.key_ciphertext,aad(d,d.email));const subject='RealVolt custom email test',body='This is a RealVolt custom sender test. No client information is included.';
  const r=await s.rpc('rv_mail_reserve',{p_user:u.id,p_to:u.email,p_subject:subject,p_body:body,p_contact:null,p_sender:d.email});if(r.error||!r.data)throw new Error('Sending limit or audit unavailable');const id=String(r.data);
  const result=await deliverResend({from:d.email,name:identity.display_name,to:u.email,subject,text:body,idempotencyKey:'rv182k2/test/'+id},key,fetch,d.domain);const saved=await s.from('rv_mail_outbox').update({status:result.status}).eq('user_id',u.id).eq('id',id).select('id').single();if(saved.error||!saved.data||result.status!=='accepted')throw new Error('Delivery not confirmed; inspect Sent and Resend before retrying');return reply({ok:true});
 }
 return reply({error:'Unsupported operation'},400);
 }catch(e){return reply({error:e instanceof Error?e.message:'Personal settings unavailable'},400);}}


