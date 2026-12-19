import type {ResendAttachment} from './rv-resend-server';
export type OnboardingBrand={name:string;color:string;logo:string;mime:string;address?:string;manager_name?:string};
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export const headerName=(s:string)=>s.replace(/[\x00-\x1f\x7f<>",]/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'Your brokerage';
const plain=(s:string)=>s.replace(/[\x00-\x1f\x7f]/g,' ').trim().slice(0,150);
// A shared letter model keeps the email and the PDF cover page consistent.
export type WelcomeLetter={name:string;address:string[];salutation:string;paragraphs:string[];manager:string;title:string;closing:string;color:string;logo:string;mime:string};
export function welcomeLetter(brand:OnboardingBrand,person:string):WelcomeLetter{
 const name=plain(brand.name)||'Your brokerage',agent=plain(person)||'there';
 const address=String(brand.address||'').slice(0,500).split(/\r?\n/).map(line=>line.replace(/[\x00-\x1f\x7f]/g,' ').trim()).filter(Boolean);
 const manager=plain(brand.manager_name||'');
 return {name,address,salutation:'Dear '+agent+',',paragraphs:[
  'On behalf of '+name+', it is our pleasure to welcome you to our brokerage. Your membership is now active, and we look forward to supporting you as you build your real estate business.',
  'A copy of your electronically accepted brokerage membership agreement is enclosed for your records. You can also access it in your RealVolt profile and billing section.',
  'Thank you for choosing to be part of our brokerage. We are pleased to have you on our team and wish you continued success.'
 ],closing:'Warm regards,',manager:manager||'Brokerage Management',title:manager?'Brokerage Management':'',color:/^#[0-9a-f]{6}$/i.test(brand.color)?brand.color:'#193e32',logo:brand.logo,mime:brand.mime};
}
export function renderOnboarding(brand:OnboardingBrand,person:string,kind:'invite'|'welcome',link:string,attachmentName?:string){
 const name=plain(brand.name)||'Your brokerage',agent=plain(person)||'there',color=/^#[0-9a-f]{6}$/i.test(brand.color)?brand.color:'#193e32';
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
 const ink=.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]>.179?'#13221e':'#ffffff';
 if(kind==='welcome'&&!attachmentName)throw new Error('Accepted agreement attachment required');
 const img:ResendAttachment[]=(brand.logo&&['image/png','image/jpeg'].includes(brand.mime))?[{filename:brand.mime==='image/png'?'brokerage-logo.png':'brokerage-logo.jpg',content:brand.logo,content_id:'rv-brokerage-logo'}]:[];
 const letter=kind==='welcome'?welcomeLetter(brand,person):null;
 const title=kind==='invite'?'You’re invited to join '+name:'Welcome to '+name;
 const body=kind==='invite'?'Your brokerage has invited you to RealVolt. Set up your secure login, review your brokerage agreement and accept the invitation.':'Your brokerage membership is active. Your electronically accepted brokerage agreement is attached. Keep a copy for your records.';
 const button=kind==='invite'?'Review & accept invitation':'Open your RealVolt workspace';
 const note=kind==='invite'?'If you did not expect this email, contact your brokerage. Keep this invitation link private.':'You can also find your accepted agreement in My profile & billing. No payment is collected by this email.';
 const subject=headerName(name)+(kind==='invite'?' — invitation to join RealVolt':' — welcome to your brokerage');
 const text=letter?[letter.name,...letter.address,'',title,'',letter.salutation,'',...letter.paragraphs.flatMap(p=>[p,'']),letter.closing,letter.manager,letter.title,letter.name,'',button+': '+link,'','Attachment: '+attachmentName,note,'','Powered by RealVolt'].filter((line,i,all)=>line!==''||all[i-1]!=='').join('\n'):title+'\n\nHello '+agent+',\n\n'+body+'\n\n'+button+': '+link+'\n\n'+(attachmentName?'Attachment: '+attachmentName+'\n\n':'')+note+'\n\n'+name+' · Powered by RealVolt';
 const html='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f3;font-family:Arial,sans-serif;color:#203831"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:600px;background:#fff;border:1px solid #e0e7df;border-radius:14px" cellpadding="0" cellspacing="0"><tr><td style="padding:28px 28px 20px;border-bottom:4px solid '+color+'">'+(img.length?'<img src="cid:rv-brokerage-logo" alt="'+escape(name)+' logo" width="140" style="display:block;max-width:140px;max-height:96px;height:auto;margin-bottom:14px">':'')+'<strong style="font-size:20px">'+escape(name)+'</strong>'+(letter?.address.length?'<div style="font-size:14px;line-height:1.5;margin-top:7px;color:#506257">'+letter.address.map(escape).join('<br>')+'</div>':'')+'</td></tr><tr><td style="padding:28px"><h1 style="font-size:26px;line-height:1.28;margin:0 0 20px">'+escape(title)+'</h1><p style="font-size:16px;line-height:1.6">'+escape(letter?letter.salutation:'Hello '+agent+',')+'</p>'+(letter?letter.paragraphs.map(p=>'<p style="font-size:16px;line-height:1.6">'+escape(p)+'</p>').join('')+'<p style="font-size:16px;line-height:1.6;margin:24px 0">'+escape(letter.closing)+'<br><strong>'+escape(letter.manager)+'</strong>'+(letter.title?'<br>'+escape(letter.title):'')+'<br>'+escape(letter.name)+'</p>':'<p style="font-size:16px;line-height:1.6">'+escape(body)+'</p>')+(attachmentName?'<p style="background:#f4f6f3;padding:14px;border-radius:8px"><strong>Accepted agreement</strong><br>'+escape(attachmentName)+'</p>':'')+'<p style="margin:28px 0"><a href="'+escape(link)+'" style="background:'+color+';color:'+ink+';padding:15px 24px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">'+escape(button)+'</a></p><p style="font-size:13px;line-height:1.6;color:#506257">Having trouble with the button? <a style="color:#193e32;text-decoration:underline" href="'+escape(link)+'">'+(kind==='invite'?'Open invitation here':'Open your workspace here')+'</a></p><p style="font-size:13px;color:#506257;line-height:1.6">'+escape(note)+'</p></td></tr><tr><td style="padding:20px 28px;border-top:1px solid #e0e7df;font-size:12px;color:#506257">'+escape(name)+'<br>Powered by <strong>RealVolt</strong></td></tr></table></td></tr></table>';
 return {subject,text,html,attachments:img};
}

