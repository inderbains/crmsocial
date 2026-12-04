import nodemailer from 'nodemailer';
import {resolveTxt,resolve4} from 'node:dns/promises';
export type SmtpCredentials={host:string;port:number;email:string;password:string};
export async function smtpTransport(c:SmtpCredentials){
 const allowed=(process.env.RV_SMTP_ALLOWED_HOSTS||'smtp.hostinger.com').split(',').map(x=>x.trim().toLowerCase());
 if(!allowed.includes(c.host)||!([465,587].includes(c.port)))throw new Error('SMTP server not approved by RealVolt');
 const addresses=await resolve4(c.host);
 if(!addresses.length||addresses.some(ip=>!publicSmtpIPv4(ip)))throw new Error('SMTP host must resolve only to public IPv4 addresses');
 return nodemailer.createTransport({host:addresses[0],port:c.port,secure:c.port===465,requireTLS:true,auth:{user:c.email,pass:c.password},tls:{servername:c.host,rejectUnauthorized:true,minVersion:'TLSv1.2'},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:20000,disableFileAccess:true,disableUrlAccess:true});
}
async function txt(name:string,prefix:string){try{const records=(await resolveTxt(name)).map(x=>x.join(''));return records.some(x=>x.toLowerCase().startsWith(prefix))?'present':'not found';}catch(e){return ['ENODATA','ENOTFOUND'].includes((e as NodeJS.ErrnoException).code||'')?'not found':'unavailable';}}
export async function domainHealth(email:string,selector:string){const domain=email.split('@')[1];if(!domain||! /^[a-z0-9.-]+$/i.test(domain))throw new Error('Invalid sender domain');if(selector&&!/^[a-z0-9_-]{1,63}$/i.test(selector))throw new Error('Invalid DKIM selector');const [spf,dmarc,dkim]=await Promise.all([txt(domain,'v=spf1'),txt('_dmarc.'+domain,'v=dmarc1'),selector?txt(selector+'._domainkey.'+domain,'v=dkim1'):Promise.resolve('selector required')]);return {domain,spf,dmarc,dkim};}

// Deliberately IPv4-only for the SMTP pilot; reject special-use ranges.
export function publicSmtpIPv4(ip:string){
 const a=ip.split('.').map(Number);if(a.length!==4||!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)||a.some(n=>!Number.isInteger(n)||n<0||n>255))return false;
 const [x,y,z]=a;return !(x===0||x===10||x===127||x>=224||(x===100&&y>=64&&y<=127)||(x===169&&y===254)||(x===172&&y>=16&&y<=31)||(x===192&&(y===168||y===0||(y===88&&z===99)))||(x===198&&(y===18||y===19||(y===51&&z===100)))||(x===203&&y===0&&z===113));
}
