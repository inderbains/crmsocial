import {db,env} from './rv-mail-server';
import {deliverResend,resendSystemIdentity} from './rv-resend-server';
import {managedOutboundLive} from './rv-outbound-182l';
import {customSendingKey} from './rv-custom-domain-182k';
import {archiveSentFiles} from './rv-mail-archive-182n';
import {renderOnboarding,headerName,welcomeLetter,type OnboardingBrand} from './rv-onboarding-brand-188';
import {agreementAttachment} from './rv-agreement-pdf-188';

export async function onboardingBrand(brokerage:string):Promise<OnboardingBrand>{
 const r=await db().rpc('rv188_mail_brand',{p_brokerage:brokerage});
 if(r.error||!r.data?.name)throw new Error('Brokerage branding unavailable');
 return r.data as OnboardingBrand;
}
export async function onboardingTransport(brand:OnboardingBrand,brokerage:string,admin:string|null){
 const system=resendSystemIdentity();
 if(system.from!=='notifications@realvolt.ca')throw new Error('Configure transactional sender');
 const fallback={from:system.from,name:headerName(brand.name)+' via RealVolt',key:env('RESEND_API_KEY'),domain:'realvolt.ca',custom:false};
 // Custom senders remain under the existing managed outbound release gate, using
 // the exact current approved address and the domain-scoped verified credential.
 if(!admin||!managedOutboundLive())return fallback;
 const r=await db().rpc('rv182g_brokerage_sender',{p_user:admin,p_brokerage:brokerage});
 const sender=r.data?.length===1?r.data[0]?.email:undefined;
 if(r.error||typeof sender!=='string'||sender.endsWith('@realvolt.ca'))return fallback;
 try{const transport=await customSendingKey(admin,brokerage,sender);return {from:sender,name:headerName(brand.name),...transport,custom:true};}catch{return fallback;}
}
// Claims only a durable accepted-invitation job. No body, address or contract is
// supplied by the requesting browser; all are derived from the stored receipt.
export async function processWelcome(offer:string|null=null,actor:string|null=null){
 const store=db(),r=await store.rpc('rv188_claim_welcome',{p_offer:offer,p_actor:actor});
 if(r.error)throw new Error('Welcome queue unavailable');
 const j=r.data;if(!j)return {status:'not-claimed'};
 let status:'accepted'|'failed'|'unknown'='failed',provider:string|null=null,attempted=false;
 try{
  const stored=await onboardingBrand(j.brokerage_id);
  const brand={...stored,name:j.brokerage_name||stored.name};
  const transport=await onboardingTransport(brand,j.brokerage_id,j.admin_id);
  const file=await agreementAttachment(j.agreement,welcomeLetter(brand,j.signer_name));
  const rendered=renderOnboarding(brand,j.signer_name,'welcome','https://realvolt.ca/login/',file.filename);
  const reservation=await store.rpc('rv188_reserve_welcome',{p_offer:j.id,p_sender:transport.from,p_admin:j.admin_id,p_subject:rendered.subject});
  if(reservation.error||!reservation.data)throw new Error('Welcome reservation unavailable');
  await archiveSentFiles('brokerage',String(reservation.data),[file]);
  attempted=true;
  const result=await deliverResend({from:transport.from,name:transport.name,to:j.recipient,subject:rendered.subject,text:rendered.text,html:rendered.html,attachments:[...rendered.attachments,file],idempotencyKey:'rv188/welcome/'+j.id},transport.key,fetch,transport.domain);
  status=result.status;provider=result.providerId??null;
 }catch{status=attempted?'unknown':'failed';}
 const logged=await store.rpc('rv188_finish_welcome',{p_offer:j.id,p_status:status,p_provider:provider});
 if(logged.error||logged.data!==true)throw new Error('Welcome status uncertain; check Brokerage Sent');
 return {status};
}

