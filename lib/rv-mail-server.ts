import {archiveSentFiles} from './rv-mail-archive-182n';
import {deliverResend,type ResendAttachment} from './rv-resend-server';
import {personalOutbound,personalLive} from './rv-outbound-182l';
import {createClient} from '@supabase/supabase-js';
import {randomBytes,createCipheriv,createDecipheriv,createHash} from 'node:crypto';
export function env(k:string){const v=process.env[k];if(!v)throw new Error('Mail setup incomplete: '+k);return v;}
export function db(){return createClient(env('NEXT_PUBLIC_SUPABASE_URL'),env('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});}
export async function actor(req:Request){const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!token)throw new Error('Sign in first');const {data,error}=await db().auth.getUser(token);if(error||!data.user||!data.user.email_confirmed_at)throw new Error('Sign in with a verified account');return data.user;}
export const random=()=>randomBytes(32).toString('base64url');
export const challenge=(v:string)=>createHash('sha256').update(v).digest('base64url');
function key(){const k=Buffer.from(env('RV_MAIL_ENCRYPTION_KEY'),'base64');if(k.length!==32)throw new Error('Mail encryption key must be 32 bytes');return k;}
export function seal(value:string,owner:string){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);c.setAAD(Buffer.from(owner));return [iv.toString('base64'),Buffer.concat([c.update(value,'utf8'),c.final()]).toString('base64'),c.getAuthTag().toString('base64')].join('.');}
export function unseal(value:string,owner:string){const [i,c,t]=value.split('.');const d=createDecipheriv('aes-256-gcm',key(),Buffer.from(i,'base64'));d.setAAD(Buffer.from(owner));d.setAuthTag(Buffer.from(t,'base64'));return Buffer.concat([d.update(Buffer.from(c,'base64')),d.final()]).toString('utf8');}
export function emailOK(v:string){return v.length<=254&&/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(v);}
export async function sendMail(owner:string,to:string,subject:string,body:string,contactId:string|null,attachments: {filename:string;content:string}[]=[],privateBody=false,expectedSender?:string,html?:string,inlineLogo?:ResendAttachment|ResendAttachment[]){const store=db();if(personalLive(owner)){
 const {identity,key,domain}=await personalOutbound(owner);
 const branding=inlineLogo?(Array.isArray(inlineLogo)?inlineLogo:[inlineLogo]):[];
 const ids=new Set(['rv-open-house-logo','rv-open-house-agent-logo','rv-open-house-headshot']);
 if(branding.length>3||new Set(branding.map(a=>a.content_id)).size!==branding.length||branding.some(a=>!a.content_id||!ids.has(a.content_id)||!html?.includes('cid:'+a.content_id)))throw new Error('Invalid inline branding');
 if(expectedSender&&expectedSender!==identity.email)throw new Error('Mailbox changed; prior scheduled send needs review');
 if(!key.startsWith('re_'))throw new Error('Resend configuration incomplete');
 const reservation=await store.rpc('rv_mail_reserve',{p_user:owner,p_to:to,p_subject:subject,p_body:privateBody?'System message (content omitted)':body,p_contact:contactId,p_sender:identity.email});
 if(reservation.error?.message==='Mail pilot sending limit reached'){const err=new Error('Managed email rate limit reached before delivery');err.name='RealVoltMailRateLimit';throw err;}
 if(reservation.error||!reservation.data)throw new Error('Mail audit or sending limit unavailable');
 const id=String(reservation.data);
 await archiveSentFiles('personal',id,attachments);
 const result=await deliverResend({from:identity.email,name:identity.display_name,to,subject,text:body,html,attachments:[...attachments.map(a=>({...a,filename:a.filename.replace(/[^A-Za-z0-9._-]/g,'_')})),...branding],idempotencyKey:`rv182f/mail/${id}`},key,fetch,domain);
 const logged=await store.from('rv_mail_outbox').update({status:result.status,provider_id:result.providerId??null}).eq('id',id).eq('user_id',owner).select('id').maybeSingle();
 if(logged.error||!logged.data)throw new Error('Delivery status uncertain; check Resend before retrying');
 return {status:result.status,id};
 }throw new Error('Managed email delivery is not enabled; legacy mail is retired');
}

