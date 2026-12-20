// Shared trusted letterhead model. Do not accept brand data from a browser request.
const clean=(v)=>String(v??'').replace(/[\x00-\x1f\x7f]/g,' ').trim();
const esc=(v)=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function closingBrand(brokerage,brand,sender){
 const name=clean(brokerage.name)||'Brokerage';
 const address=String(brokerage.address||brand?.address||'').split(/\r?\n/).map(clean).filter(Boolean);
 const color=/^#[0-9a-f]{6}$/i.test(brand?.color||'')?brand.color:'#193e32';
 const logo=typeof brand?.logo==='string'&&brand.logo.length<=699052&&/^[A-Za-z0-9+/]+={0,2}$/.test(brand.logo)&&['image/png','image/jpeg'].includes(brand.mime)?brand.logo:'';
 return {name,address,phone:clean(brokerage.phone),email:clean(sender),color,logo,mime:logo?brand.mime:'',manager:clean(brand?.manager_name)};
}
export function closingInlineLogo(brand){
 return brand.logo?{filename:brand.mime==='image/png'?'brokerage-logo.png':'brokerage-logo.jpg',content:brand.logo,content_id:'rv-closing-logo'}:null;
}
export function renderClosingEmail(brand,recipient,property,receipt,files){
 const greeting='Dear '+(clean(recipient)||'Counsel')+',';
 const message='Please find attached the Commission Instruction Report, Letter to Complete and the selected transaction documents for '+clean(property)+'.'+(receipt?' The recorded Trust Deposit Receipt is also attached.':'');
 const thanks='Thank you for your assistance. Please confirm receipt and contact our office if any additional information is required.';
 const signature=[brand.manager||'Brokerage Administration',...(brand.manager?['Brokerage Administration']:[]),brand.name,...brand.address,[brand.email,brand.phone].filter(Boolean).join(' | ')].filter(Boolean);
 const text=[greeting,message,thanks,'Kind regards,\n'+signature.join('\n')].join('\n\n');
 const inlineLogo=closingInlineLogo(brand);
 const html='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f3;color:#182f28;font-family:Arial,sans-serif"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#fff;border:1px solid #e1e6e1;border-radius:12px"><tr><td style="padding:25px 28px;border-bottom:4px solid '+brand.color+'">'+(inlineLogo?'<img src="cid:rv-closing-logo" alt="'+esc(brand.name)+' logo" width="132" style="display:block;max-width:132px;max-height:80px;height:auto;margin-bottom:12px">':'')+'<strong style="font-size:21px">'+esc(brand.name)+'</strong>'+(brand.address.length?'<div style="font-size:13px;line-height:1.5;color:#52655b;margin-top:5px">'+brand.address.map(esc).join('<br>')+'</div>':'')+'</td></tr><tr><td style="padding:28px"><h1 style="font-size:23px;margin:0 0 8px;line-height:1.25">CIR and completion instructions</h1><p style="margin:0 0 24px;color:#52655b;font-size:15px">'+esc(property)+'</p><p style="font-size:15px;line-height:1.55">'+esc(greeting)+'</p><p style="font-size:15px;line-height:1.55">'+esc(message)+'</p><div style="margin:20px 0;background:#f4f6f3;border-left:3px solid '+brand.color+';padding:14px 17px;font-size:14px;line-height:1.6"><strong>Attached documents</strong><ul style="margin:7px 0;padding-left:20px">'+files.map(f=>'<li>'+esc(f)+'</li>').join('')+'</ul></div><p style="font-size:15px;line-height:1.55">'+esc(thanks)+'</p><p style="font-size:15px;line-height:1.55;margin-top:24px">Kind regards,<br><strong>'+esc(signature[0])+'</strong><br>'+signature.slice(1).map(esc).join('<br>')+'</p></td></tr><tr><td style="padding:17px 28px;border-top:1px solid #e1e6e1;font-size:12px;color:#52655b">'+esc(brand.name)+' &middot; Sent securely through RealVolt</td></tr></table></td></tr></table>';
 return {text,html,inlineLogo};
}
