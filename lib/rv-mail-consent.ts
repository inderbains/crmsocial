import {db,env,emailOK} from './rv-mail-server';
export async function assertNotUnsubscribed(owner:string,email:string){
 const r=await db().from('rv_mail_marketing_preferences').select('unsubscribed_at').eq('user_id',owner).eq('recipient',email.trim().toLowerCase()).maybeSingle();
 if(r.error)throw new Error('Marketing preferences unavailable; install SQL 149');
 if(r.data?.unsubscribed_at)throw new Error('Recipient has unsubscribed from marketing');
}
export async function marketingBody(owner:string,email:string,contactId:string,body:string,identity:string,address:string){
 const recipient=email.trim().toLowerCase(); if(!emailOK(recipient)||!identity.trim()||identity.length>200||!address.trim()||address.length>500)throw new Error('Enter sender name and mailing address');
 const s=db();const c=await s.from('crm_contacts').select('email,communication_consent').eq('id',contactId).eq('user_id',owner).single();
 if(c.error||c.data?.communication_consent!=='Opted in'||String(c.data.email).trim().toLowerCase()!==recipient)throw new Error('Marketing requires recorded contact opt-in');
 await assertNotUnsubscribed(owner,recipient);
 // Opaque token: encrypted owner and recipient, with a fixed domain-specific AAD. Tokens are never exposed in API responses.
 const {seal}=await import('./rv-mail-server');
 const token=seal(JSON.stringify({owner,recipient}), 'rv-marketing-unsubscribe-v149');
 const origin=new URL(env('RV_MAIL_ORIGIN'));if(origin.protocol!=='https:')throw new Error('Marketing requires HTTPS');
 return body+'\n\n'+identity.trim()+'\n'+address.trim()+'\nUnsubscribe from marketing emails: '+origin.origin+'/api/rv-mail/unsubscribe?t='+encodeURIComponent(token);
}
export async function unsubscribe(token:string){
 if(token.length>2048)throw new Error('Invalid link');const {unseal}=await import('./rv-mail-server');
 const {owner,recipient}=JSON.parse(unseal(token,'rv-marketing-unsubscribe-v149'));
 if(typeof owner!=='string'||typeof recipient!=='string'||!emailOK(recipient)||! /^[0-9a-f-]{36}$/i.test(owner))throw new Error('Invalid link');
 const r=await db().from('rv_mail_marketing_preferences').upsert({user_id:owner,recipient,unsubscribed_at:new Date().toISOString()},{onConflict:'user_id,recipient'});if(r.error)throw new Error('Unable to save preference');
}
