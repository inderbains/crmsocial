// Server-side transport. Callers must authorize the sender and recipient before use.
export type ResendAttachment = {filename:string;content:string};
export type ResendMessage = {from:string;name:string;to:string;subject:string;text:string;html?:string;replyTo?:string;attachments?:ResendAttachment[];idempotencyKey:string};
export type ResendResult = {status:'accepted'|'failed'|'unknown';providerId?:string;httpStatus?:number};
const email = (s:string) => s.length<=254 && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s);
export function resendSystemIdentity(env:NodeJS.ProcessEnv=process.env){
 const from=(env.RV_RESEND_FROM_EMAIL||'').trim().toLowerCase();
 const name=(env.RV_RESEND_FROM_NAME||'RealVolt').trim();
 if(!email(from)||!from.endsWith('@realvolt.ca')||!name||name.length>100||/[\r\n<>]/.test(name))throw new Error('Configure the RealVolt Resend sender');
 if(!env.RESEND_API_KEY?.startsWith('re_'))throw new Error('Configure RESEND_API_KEY on the server');
 return {from,name};
}
export async function deliverResend(m:ResendMessage, apiKey:string, request:typeof fetch=fetch, authorizedDomain='realvolt.ca'):Promise<ResendResult>{
 if(!apiKey.startsWith('re_')||!email(m.from)||m.from.toLowerCase().split('@')[1]!==authorizedDomain||!email(m.to)||!m.name||m.name.length>100||/[\r\n<>]/.test(m.name)||!m.subject||m.subject.length>250||/[\r\n]/.test(m.subject)||!m.text||m.text.length>20000||!m.idempotencyKey||m.idempotencyKey.length>256||! /^[A-Za-z0-9._/-]+$/.test(m.idempotencyKey)|| (m.replyTo!==undefined&&!email(m.replyTo)))throw new Error('Invalid managed email request');
 const attachments=m.attachments||[];
 if(attachments.length>24||attachments.some(a=>!a.filename||a.filename.length>200||! /^[A-Za-z0-9._-]+$/.test(a.filename)||! /^[A-Za-z0-9+/]+={0,2}$/.test(a.content)||Buffer.from(a.content,'base64').subarray(0,5).toString()!=='%PDF-')||attachments.reduce((n,a)=>n+Buffer.from(a.content,'base64').length,0)>10*1024*1024)throw new Error('Invalid PDF attachments or size exceeds 10 MB');
 const payload={from:`${m.name} <${m.from}>`,to:[m.to],subject:m.subject,text:m.text,...(m.html?{html:m.html}:{}),...(m.replyTo?{reply_to:m.replyTo}:{}),...(attachments.length?{attachments}: {})};
 try{
  const r=await request('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':m.idempotencyKey},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000),redirect:'error'});
  if(!r.ok)return {status:r.status>=500||[408,409,429].includes(r.status)?'unknown':'failed',httpStatus:r.status};
  const result=await r.json() as {id?:unknown};
  return typeof result.id==='string'&&result.id.length>0?{status:'accepted',providerId:result.id,httpStatus:r.status}:{status:'unknown',httpStatus:r.status};
 }catch{return {status:'unknown'};}
}
