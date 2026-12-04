import nodemailer from 'nodemailer';
import {resolveTxt} from 'node:dns/promises';
export type SmtpCredentials={host:string;port:number;email:string;password:string};
export function smtpTransport(c:SmtpCredentials){
 const allowed=(process.env.RV_SMTP_ALLOWED_HOSTS||'smtp.hostinger.com').split(',').map(x=>x.trim().toLowerCase());
 if(!allowed.includes(c.host)||!([465,587].includes(c.port)))throw new Error('SMTP server not approved by RealVolt');
 return nodemailer.createTransport({host:c.host,port:c.port,secure:c.port===465,requireTLS:true,auth:{user:c.email,pass:c.password},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,disableFileAccess:true,disableUrlAccess:true});
}
async function txt(name:string,prefix:string){try{const records=(await resolveTxt(name)).map(x=>x.join(''));return records.some(x=>x.toLowerCase().startsWith(prefix))?'present':'not found';}catch(e){return ['ENODATA','ENOTFOUND'].includes((e as NodeJS.ErrnoException).code||'')?'not found':'unavailable';}}
export async function domainHealth(email:string,selector:string){const domain=email.split('@')[1];if(!domain||! /^[a-z0-9.-]+$/i.test(domain))throw new Error('Invalid sender domain');if(selector&&!/^[a-z0-9_-]{1,63}$/i.test(selector))throw new Error('Invalid DKIM selector');const [spf,dmarc,dkim]=await Promise.all([txt(domain,'v=spf1'),txt('_dmarc.'+domain,'v=dmarc1'),selector?txt(selector+'._domainkey.'+domain,'v=dkim1'):Promise.resolve('selector required')]);return {domain,spf,dmarc,dkim};}
