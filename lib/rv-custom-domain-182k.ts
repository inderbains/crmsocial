import {Resolver} from 'node:dns/promises';
import {db,env,seal,unseal} from './rv-mail-server';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function customAddress(local:string,domain:string){
 if(!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(local)||local.length>64||local.length+domain.length+1>254||domain==='realvolt.ca'||domain.endsWith('.realvolt.ca'))throw new Error('Invalid business email address');
 return local+'@'+domain;
}
export async function domainProvider(path:string,method='GET',body?:object){
 const key=env('RV_RESEND_MANAGEMENT_API_KEY');if(!key.startsWith('re_'))throw new Error('Domain management key missing');
 const r=await fetch('https://api.resend.com'+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok)throw new Error('Domain provider operation failed');return await r.json();
}
type Domain={brokerage_id:string;domain:string;ownership_token:string;provider_id:string;state:string};
export async function verifiedDomain(d:Domain,requireReceiving=false){
 if(!uuid.test(d.provider_id)||!d.ownership_token||!d.domain||d.domain==='realvolt.ca'||d.domain.endsWith('.realvolt.ca')||!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d.domain))throw new Error('Domain configuration invalid');
 const resolver=new Resolver({timeout:3000,tries:2});
 const txt=await resolver.resolveTxt('_realvolt-verify.'+d.domain+'.');
 if(!txt.some(r=>r.join('')===d.ownership_token))throw new Error('Domain ownership record missing');
 const p=await domainProvider('/domains/'+d.provider_id);
 if(p.id!==d.provider_id||p.name!==d.domain||p.status!=='verified'||p.capabilities?.sending!=='enabled'||!['enabled','disabled'].includes(p.capabilities?.receiving))throw new Error('Domain not verified for sending');
 if(requireReceiving){
  if(p.capabilities?.receiving!=='enabled')throw new Error('Domain receiving not enabled');
  const expected=(Array.isArray(p.records)?p.records:[]).filter((r:any)=>r.type==='MX'&&(r.record==='Receiving'||['@',d.domain,d.domain+'.'].includes(r.name))&&typeof r.value==='string').map((r:any)=>r.value.toLowerCase().replace(/\.$/,''));
  const actual=await resolver.resolveMx(d.domain+'.');
  if(!expected.length||!actual.length||!actual.every(r=>expected.includes(r.exchange.toLowerCase().replace(/\.$/,'')))||!expected.every((host:string)=>actual.some(r=>r.exchange.toLowerCase().replace(/\.$/,'')===host)))throw new Error('Receiving MX does not match the approved provider');
 }
}
async function admin(user:string,id:string){
 const s=db();const [a,u,inactive]=await Promise.all([s.rpc('rv147_admin',{p_user:user,p_brokerage:id}),s.auth.admin.getUserById(user),s.from('office_agents').select('id').eq('user_id',user).eq('status','Inactive').limit(1)]);
 const person=u.data?.user;
 if(a.error||a.data!==true||u.error||!person?.email_confirmed_at||(person.banned_until&&Date.parse(person.banned_until)>Date.now())||inactive.error||inactive.data?.length)throw new Error('Brokerage authorization unavailable');
}
const aad=(id:string,provider:string,email:string)=>'rv182k:'+id+':'+provider+':'+email;
export async function configureCustomSender(user:string,id:string,local:string){
 const s=db();await admin(user,id);
 const q=await s.from('rv182f_domains').select('*').eq('brokerage_id',id).single();if(q.error||!q.data)throw new Error('Connect your domain first');const d=q.data as Domain;
 const email=customAddress(local,d.domain);await verifiedDomain(d);
 // Refuse activation unless a normal brokerage mailbox already exists and is active.
 const provision=await s.rpc('rv182i_provision',{p_user:user,p_brokerage:id});if(provision.error||!provision.data)throw new Error('Brokerage mailbox unavailable');
 // Check encryption before creating any provider credential.
 seal('configuration-check',aad(id,d.provider_id,email));
 await admin(user,id);
 const previous=await s.from('rv182k_custom_senders').select('*').eq('brokerage_id',id).maybeSingle();if(previous.error)throw new Error('Custom sender storage unavailable');
 if(previous.data){
  const old=previous.data;
  if(old.status!=='ready'||old.email!==email||old.provider_id!==d.provider_id)throw new Error('Existing sender requires platform review before changes');
  if(!unseal(old.key_ciphertext,aad(id,d.provider_id,email)).startsWith('re_'))throw new Error('Stored credential unavailable');
  const v=await s.from('rv182f_domains').update({state:'verified'}).eq('brokerage_id',id).eq('provider_id',d.provider_id).select('domain').single();if(v.error||!v.data)throw new Error('Domain status unavailable');
  await admin(user,id);
  const r=await s.from('rv182k_custom_senders').update({enabled:true}).eq('brokerage_id',id).eq('status','ready').eq('provider_id',d.provider_id).select('email').single();if(r.error||!r.data)throw new Error('Sender activation failed');return;
 }
 const lock=await s.from('rv182k_custom_senders').insert({brokerage_id:id,provider_id:d.provider_id,email}).select('email').single();if(lock.error||!lock.data)throw new Error('Sender setup already in progress');
 let keyId='';let persisted=false;
 try{
  await admin(user,id);await verifiedDomain(d);
  const k=await domainProvider('/api-keys','POST',{name:'RealVolt '+id,permission:'sending_access',domain_id:d.provider_id});
  if(typeof k.id==='string'&&uuid.test(k.id))keyId=k.id;
  if(!keyId||typeof k.token!=='string'||!k.token.startsWith('re_'))throw new Error('Invalid provider credential');
  const encrypted=seal(k.token,aad(id,d.provider_id,email));
  const v=await s.from('rv182f_domains').update({state:'verified'}).eq('brokerage_id',id).eq('provider_id',d.provider_id).select('domain').single();if(v.error||!v.data)throw new Error('Domain status unavailable');
  await admin(user,id);
  const saved=await s.from('rv182k_custom_senders').update({key_id:keyId,key_ciphertext:encrypted,status:'ready',enabled:true}).eq('brokerage_id',id).eq('status','creating').eq('provider_id',d.provider_id).select('email').single();
  if(saved.error||!saved.data)throw new Error('Credential save uncertain');persisted=true;
 }catch{
  // No retries on ambiguous API or DB results. Inspect provider before any reset.
  if(!persisted)await s.from('rv182k_custom_senders').update({status:'review_required',enabled:false,...(keyId?{key_id:keyId}:{})}).eq('brokerage_id',id).eq('status','creating');
  throw new Error('Custom sender setup requires platform review. Do not create another key until reconciled.');
 }
}
export async function disableCustomSender(user:string,id:string){
 await admin(user,id);const r=await db().from('rv182k_custom_senders').update({enabled:false}).eq('brokerage_id',id).eq('status','ready').select('email').single();if(r.error||!r.data)throw new Error('Custom sender unavailable');
}
export async function customSendingKey(user:string,id:string,email:string){
 await admin(user,id);const s=db();const [c,d]=await Promise.all([s.from('rv182k_custom_senders').select('*').eq('brokerage_id',id).eq('status','ready').eq('enabled',true).eq('email',email).single(),s.from('rv182f_domains').select('*').eq('brokerage_id',id).eq('state','verified').single()]);
 if(c.error||d.error||!c.data||!d.data||c.data.provider_id!==d.data.provider_id||email.split('@')[1]!==d.data.domain)throw new Error('Custom sender unavailable');
 const domain=d.data as Domain;await verifiedDomain(domain);
 const key=unseal(c.data.key_ciphertext,aad(id,domain.provider_id,email));if(!key.startsWith('re_'))throw new Error('Custom credential unavailable');return {key,domain:domain.domain};
}
