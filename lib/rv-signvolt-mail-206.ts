import {createHash} from 'node:crypto';
const escape=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const safeText=(value:string)=>escape(value).replace(/\r?\n/g,'<br>');
function frame(heading:string,content:string){
 return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"></head><body style="margin:0;background:#f2f5f7;font-family:Arial,Helvetica,sans-serif;color:#162f40"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f2f5f7"><tr><td align="center" style="padding:30px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:570px;background:#fff;border:1px solid #dce5e9;border-radius:16px;overflow:hidden"><tr><td style="background:#173644;padding:23px 30px;color:white;font-size:23px;font-weight:bold">SignVolt<span style="color:#69dbc2">.</span><span style="font-size:12px;font-weight:normal;color:#c7e3e2;margin-left:12px">by RealVolt</span></td></tr><tr><td style="padding:32px 30px;font-size:15px;line-height:1.65"><h1 style="font-size:24px;line-height:1.3;margin:0 0 20px;color:#173644">${escape(heading)}</h1>${content}</td></tr><tr><td style="background:#f7f9fa;border-top:1px solid #e1e8eb;padding:20px 30px;text-align:center;font-size:12px;line-height:1.5;color:#5c707b">Secure electronic signing with SignVolt by RealVolt<br>Only use signing links and codes intended for you.</td></tr></table></td></tr></table></body></html>`;
}
// Render HTML only from the existing verified SignVolt transport templates.
// If the template changes, keep the original text email rather than guessing.
export function renderSignVoltMail(key:string,subject:string,text:string):string|undefined{
 if(key.startsWith('signvolt-invite/')){
  const match=text.match(/\n\nOpen SignVolt:\n([^\r\n]+)\n\n(?:A verification code will be sent to your email before you can view and sign\.|Open your private invitation link to review and sign\. Do not forward this link\.) This request expires ([^\r\n]+)\.$/);
  if(!match||!subject.startsWith('Please sign: '))return;
  let url:URL;
  try{url=new URL(match[1])}catch{return}
  if(!['https://realvolt.ca','https://www.realvolt.ca'].includes(url.origin)||url.pathname!=='/sign/'||url.username||url.password||url.search||!/^#token=[a-f0-9]{64}$/.test(url.hash))return;
  const token=url.hash.slice(7);
  if(createHash('sha256').update(token).digest('hex')!==key.split('/').at(-1))return;
  const introduction=text.slice(0,match.index).trimEnd();
  const expiry=new Date(match[2]);
  const expires=Number.isNaN(expiry.getTime())?match[2]:new Intl.DateTimeFormat('en-CA',{dateStyle:'medium',timeStyle:'short',timeZone:'America/Vancouver'}).format(expiry)+' (Pacific time)';
  return frame('You have a document to sign',`<p style="margin:0 0 18px">${safeText(introduction)}</p><div style="padding:16px;background:#f4f8f8;border:1px solid #dcebe8;border-radius:10px;margin:18px 0"><span style="font-size:12px;color:#657a83">DOCUMENT</span><br><strong>${escape(subject.slice(13))}</strong></div><p style="margin:24px 0;text-align:center"><a href="${escape(url.href)}" style="display:inline-block;background:#19745f;color:#fff;text-decoration:none;font-weight:bold;padding:15px 35px;border-radius:9px">Review &amp; Sign</a></p><p style="font-size:14px;color:#435967">Open your private invitation link to review and sign the document. Do not forward this link to anyone else.</p><p style="font-size:13px;color:#435967">Link expires: ${escape(expires)}</p><p style="font-size:12px;color:#657a83">If the button does not work, copy this link into your browser:<br><a style="color:#19745f;word-break:break-all;overflow-wrap:anywhere" href="${escape(url.href)}">${escape(url.href)}</a></p>`);
 }
 if(key.startsWith('signvolt-code/')&&subject==='Your SignVolt verification code'){
  const match=text.match(/^Your code is ([0-9]{6})\. It expires in 10 minutes\.\n\nRequest: ([\s\S]+)\n\nIf you did not request this code, you can ignore this email\.$/);
  if(!match)return;
  return frame('Verify your email',`<p>Enter this security code on your SignVolt signing page.</p><div style="background:#f0f7f5;color:#135f4e;border:1px solid #d6eae3;border-radius:12px;text-align:center;padding:22px 12px;font-size:34px;letter-spacing:8px;font-weight:bold;font-family:monospace">${match[1]}</div><p style="font-size:13px;text-align:center;color:#546d79">This code expires in 10 minutes.</p><p><strong>Document:</strong> ${safeText(match[2])}</p><p style="color:#546d79;font-size:13px">Do not share this code with anyone. If you did not request it, you can ignore this email.</p>`);
 }
 if(key.startsWith('signvolt-complete/')&&subject.startsWith('Completed: ')&&text.endsWith('\n\nSignVolt by RealVolt')){
  return frame('Your signed document is ready',`<p>${safeText(text.slice(0,-'\n\nSignVolt by RealVolt'.length))}</p><div style="background:#f0f7f5;color:#245e50;padding:16px;border-radius:10px">Attached: signed PDF and signing activity certificate.</div><p>Thank you for using SignVolt.</p>`);
 }
}
