import {Resolver} from 'node:dns/promises';
import {db} from './rv-mail-server';
import {domainProvider,verifiedDomain} from './rv-custom-domain-182k';
type Domain={brokerage_id:string;domain:string;ownership_token:string;provider_id:string;state:string};
type Mx={exchange:string;priority:number};
type Record={type:string;name:string;value:string;priority?:number;ttl?:string;status?:string};
export class ReceivingSetupError extends Error{constructor(message:string){super(message);this.name='ReceivingSetupError';}}
const normalized=(s:string)=>s.toLowerCase().replace(/\.$/,'');
function recordsFor(p:any,d:Domain):Record[]{
 return (Array.isArray(p.records)?p.records:[]).filter((r:any)=>r.type==='MX'&&(r.record==='Receiving'||['@',d.domain,d.domain+'.'].includes(r.name))&&typeof r.name==='string'&&typeof r.value==='string').map((r:any)=>({type:r.type,name:r.name,value:r.value,priority:r.priority,ttl:r.ttl,status:r.status}));
}
export function compareReceivingMx(records:Record[],actual:Mx[]){
 const expected=records.map(r=>normalized(r.value));
 const found=actual.map(r=>({exchange:normalized(r.exchange),priority:r.priority}));
 const extra=found.filter(r=>!expected.includes(r.exchange)),missing=records.filter(r=>!found.some(m=>normalized(r.value)===m.exchange&&(typeof r.priority!=='number'||r.priority===m.priority)));
 const wrongPriority=found.some(m=>records.some(r=>normalized(r.value)===m.exchange&&typeof r.priority==='number'&&r.priority!==m.priority));
 return {state:!records.length?'missing_provider_record':extra.length?'conflict':missing.length||wrongPriority?'pending':'matched',found,extra};
}
async function inspectMx(domain:string,records:Record[]){
 try{return compareReceivingMx(records,await new Resolver({timeout:3000,tries:2}).resolveMx(domain+'.'));}
 catch{return {state:'unavailable',found:[],extra:[]};}
}
function inboundConfigured(){
 const secret=process.env.RV_RESEND_WEBHOOK_SECRET||'',key=process.env.RV_RESEND_MANAGEMENT_API_KEY||'';
 return process.env.RV_RESEND_INBOUND_ENABLED==='true'&&secret.startsWith('whsec_')&&Buffer.from(secret.slice(6),'base64').length>=16&&key.startsWith('re_');
}
export async function receivingRecords(d:Domain){
 const p=await domainProvider('/domains/'+d.provider_id);if(p.id!==d.provider_id||p.name!==d.domain)throw new Error('Domain mismatch');
 const records=recordsFor(p,d),prepared=p.capabilities?.receiving==='enabled';
 const q=await db().rpc('rv182n_receiving_status',{p_domain:d.domain,p_provider:d.provider_id});if(q.error)throw new Error('Receiving registry unavailable');
 const dns=prepared?await inspectMx(d.domain,records):null;
 return {prepared,approved:q.data===true,records,providerStatus:String(p.status),dns,inboundConfigured:inboundConfigured()};
}
export async function prepareReceiving(d:Domain){
 try{await verifiedDomain(d);await domainProvider('/domains/'+d.provider_id,'PATCH',{capabilities:{receiving:'enabled'}});}
 catch{throw new ReceivingSetupError('Unable to prepare receiving. Confirm the sending domain is verified and the domain management service is available.');}
}
export async function approveReceiving(user:string,brokerage:string|null,d:Domain){
 // Check ownership and preserve the existing authorized sender before any provider operation.
 try{await verifiedDomain(d);}catch{throw new ReceivingSetupError('Sending verification or domain ownership is unavailable. Refresh the domain status before activating Inbox.');}
 let p;try{p=await domainProvider('/domains/'+d.provider_id);}catch{throw new ReceivingSetupError('Unable to read the Resend domain. Refresh status and try again.');}
 if(p.id!==d.provider_id||p.name!==d.domain)throw new ReceivingSetupError('The connected Resend domain does not match. Contact the platform administrator.');
 if(p.capabilities?.receiving!=='enabled')throw new ReceivingSetupError('Receiving has not been prepared yet.');
 const records=recordsFor(p,d),dns=await inspectMx(d.domain,records);
 if(dns.state==='conflict')throw new ReceivingSetupError('Other root MX records are still active. RealVolt cannot approve incoming routing while another mail provider is present. Confirm all existing addresses are migrated before changing those records.');
 if(dns.state!=='matched')throw new ReceivingSetupError('The required receiving MX record or priority is not visible yet. Check your DNS settings and wait for propagation.');
 if(!inboundConfigured())throw new ReceivingSetupError('RealVolt incoming webhook configuration is incomplete. Contact the platform administrator before migrating mail.');
 if(!records.every(r=>r.status==='verified')){
  try{await domainProvider('/domains/'+d.provider_id+'/verify','POST');}catch{throw new ReceivingSetupError('Resend could not start verification. Refresh status and try again.');}
  throw new ReceivingSetupError('Resend verification started. Refresh the status after the receiving MX shows Verified, then activate Inbox.');
 }
 // Retain the original ownership, provider identity and exclusive routing verification.
 try{await verifiedDomain(d,true);}catch{throw new ReceivingSetupError('Receiving DNS or ownership changed during verification. Refresh status and check the required records again.');}
 const r=await db().rpc('rv182n_approve_receiving',{p_user:user,p_brokerage:brokerage,p_domain:d.domain,p_provider:d.provider_id});
 if(r.error||r.data!==true){console.warn('[rv-mail/receiving] registry approval failed',r.error?.code||'not-approved');throw new ReceivingSetupError('The domain is verified, but the authorized receiving registry could not approve this mailbox. Contact the platform administrator.');}
}

