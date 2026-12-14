import {db} from './rv-mail-server';
import {domainProvider,verifiedDomain} from './rv-custom-domain-182k';
type Domain={brokerage_id:string;domain:string;ownership_token:string;provider_id:string;state:string};
export async function receivingRecords(d:Domain){
 const p=await domainProvider('/domains/'+d.provider_id);if(p.id!==d.provider_id||p.name!==d.domain)throw new Error('Domain mismatch');
 const records=(Array.isArray(p.records)?p.records:[]).filter((r:any)=>r.type==='MX'&&(r.record==='Receiving'||['@',d.domain,d.domain+'.'].includes(r.name))&&typeof r.name==='string'&&typeof r.value==='string').map((r:any)=>({type:r.type,name:r.name,value:r.value,priority:r.priority,ttl:r.ttl,status:r.status}));
 const q=await db().rpc('rv182n_receiving_status',{p_domain:d.domain,p_provider:d.provider_id});if(q.error)throw new Error('Receiving registry unavailable');
 return {prepared:p.capabilities?.receiving==='enabled',approved:q.data===true,records,providerStatus:String(p.status)};
}
export async function prepareReceiving(d:Domain){await verifiedDomain(d);await domainProvider('/domains/'+d.provider_id,'PATCH',{capabilities:{receiving:'enabled'}});}
export async function approveReceiving(user:string,brokerage:string|null,d:Domain){await verifiedDomain(d,true);const r=await db().rpc('rv182n_approve_receiving',{p_user:user,p_brokerage:brokerage,p_domain:d.domain,p_provider:d.provider_id});if(r.error||r.data!==true)throw new Error('Receiving authorization unavailable');}
