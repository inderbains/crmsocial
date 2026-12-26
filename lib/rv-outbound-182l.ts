// One platform-wide release gate. Never expose this flag or provider keys to clients.
import {db,env,unseal} from './rv-mail-server';
import {personalSender,pilotMail,provisionManaged} from './rv-managed-mail-182f';
import {verifiedDomain} from './rv-custom-domain-182k';
export const managedOutboundLive=()=>process.env.RV_MANAGED_EMAIL_LIVE==='true';
export const personalLive=(owner:string)=>managedOutboundLive()||pilotMail(owner);
export async function personalOutbound(owner:string){
 if(managedOutboundLive())await provisionManaged(owner);
 const base=await personalSender(owner);
 if(!managedOutboundLive())return {identity:base,key:env('RESEND_API_KEY'),domain:'realvolt.ca'};
 const store=db();
 // Brokerage domain mail uses the domain-scoped sending key, and never accepts
 // a caller-supplied From address. Only an active member's exact assigned address
 // can be selected. Recheck after the external DNS/provider verification.
 const assigned=await store.rpc('rv235_agent_domain_route',{p_user:owner});
 if(assigned.error)throw new Error('Agent address settings unavailable');
 if(assigned.data){
  const d=assigned.data;
  if(!d.ready||typeof d.email!=='string'||typeof d.domain!=='string'||typeof d.provider_id!=='string'||typeof d.key_ciphertext!=='string'||typeof d.office_email!=='string'||d.email===d.office_email||d.email.split('@')[1]!==d.domain)throw new Error('Brokerage agent email unavailable; check Email Settings');
  await verifiedDomain({brokerage_id:d.brokerage_id,domain:d.domain,ownership_token:d.ownership_token,provider_id:d.provider_id,state:d.state});
  const fresh=await personalSender(owner);
  const again=await store.rpc('rv235_agent_domain_route',{p_user:owner});
  const current=again.data;
  if(again.error||!current?.ready||['id','brokerage_id','email','domain','provider_id','key_ciphertext','office_email'].some(k=>current[k]!==d[k]))throw new Error('Agent address settings changed; refresh and retry');
  const key=unseal(d.key_ciphertext,'rv182k:'+d.brokerage_id+':'+d.provider_id+':'+d.office_email);
  if(!key.startsWith('re_'))throw new Error('Brokerage domain sending credential unavailable');
  return {identity:{...fresh,email:d.email},key,domain:d.domain};
 }
 const r=await store.from('rv182k2_personal_domains').select('user_id,domain,ownership_token,provider_id,state,email,key_ciphertext,sender_state,enabled').eq('user_id',owner).maybeSingle();
 if(r.error)throw new Error('Email settings unavailable');
 const d=r.data;
 if(!d?.enabled)return {identity:base,key:env('RESEND_API_KEY'),domain:'realvolt.ca'};
 if(d.user_id!==owner||d.state!=='verified'||d.sender_state!=='ready'||typeof d.email!=='string'||typeof d.provider_id!=='string'||typeof d.key_ciphertext!=='string'||d.email.split('@')[1]!==d.domain)throw new Error('Custom email unavailable; check Email Settings');
 const membership=await store.from('brokerage_members').select('user_id').eq('user_id',owner).limit(1);
 if(membership.error||!membership.data||membership.data.length!==0)throw new Error('Personal custom email is restricted to independent accounts');
 await verifiedDomain({brokerage_id:owner,domain:d.domain,ownership_token:d.ownership_token,provider_id:d.provider_id,state:d.state});
 const fresh=await personalSender(owner);
 const current=await store.from('rv182k2_personal_domains').select('email,provider_id,key_ciphertext,state,sender_state,enabled').eq('user_id',owner).single();
 const members=await store.from('brokerage_members').select('user_id').eq('user_id',owner).limit(1);
 if(current.error||!current.data?.enabled||current.data.state!=='verified'||current.data.sender_state!=='ready'||current.data.email!==d.email||current.data.provider_id!==d.provider_id||current.data.key_ciphertext!==d.key_ciphertext||members.error||!members.data||members.data.length!==0)throw new Error('Sender settings changed; refresh and retry');
 const key=unseal(d.key_ciphertext,'rv182k2:'+owner+':'+d.provider_id+':'+d.email);
 if(!key.startsWith('re_'))throw new Error('Custom sender credential unavailable');
 return {identity:{...fresh,email:d.email},key,domain:d.domain};
}
// The public API receives only the identity; never include the transport key.
export async function personalOutboundIdentity(owner:string){
 if(!managedOutboundLive())return personalSender(owner);
 return (await personalOutbound(owner)).identity;
}

