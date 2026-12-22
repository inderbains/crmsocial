// Open House courtesy email. Only the authenticated scheduled worker builds it
// from the already-authorized event and visitor records. No remote images.
export type OpenHouseThanks = {
 visitorName?:string|null;
 address?:string|null;
 city?:string|null;
 agentName?:string|null;
 brokerageName?:string|null;
 agentEmail?:string|null;
 agentPhone?:string|null;
};
const line=(value:unknown,limit=200)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g,' ').replace(/\s+/g,' ').trim().slice(0,limit):'';
const esc=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const emailOK=(s:string)=>s.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s);
export function renderOpenHouseThanks(input:OpenHouseThanks){
 const first=line(input.visitorName,150).split(' ')[0]||'there';
 const address=line(input.address,200),city=line(input.city,100);
 const agent=line(input.agentName,150)||'Your open house host';
 const brokerage=line(input.brokerageName,150);
 const phone=line(input.agentPhone,40),email=line(input.agentEmail,240);
 const contact=[emailOK(email)?email:'',phone].filter(Boolean);
 const subject=address?'Thank you for visiting '+address:'Thank you for visiting the open house';
 const greeting='Hi '+first+',';
 const intro='It was a pleasure welcoming you to our open house. Thank you for taking the time to visit and explore the property.';
 const details='If you have any questions about the home or would like additional information, please feel free to reply. I would be happy to help.';
 const closing='Warm regards,';
 const note='Sent following your open house check-in.';
 const text=[greeting,'',intro,'',...(address?['Property visited',address,...(city?[city]:[]),'']:[]),details,'',closing,agent,...(brokerage?[brokerage]:[]),...contact,'',note].join('\n');
 const html='<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;background:#f3f5f2;font-family:Arial,Helvetica,sans-serif;color:#213a31"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #dfe6df;border-radius:12px;overflow:hidden"><tr><td style="height:5px;background:#214c3b;font-size:1px;line-height:5px">&nbsp;</td></tr>'+
 '<tr><td style="padding:28px 30px 0"><div style="font-size:15px;font-weight:700;color:#214c3b;letter-spacing:.3px">'+esc(brokerage||agent)+'</div></td></tr>'+
 '<tr><td style="padding:28px 30px 32px"><h1 style="font-family:Georgia,serif;font-size:30px;font-weight:400;line-height:1.22;margin:0 0 22px;color:#173c2d">Thank you for coming by.</h1>'+
 '<p style="font-size:16px;line-height:1.6;margin:0 0 14px">'+esc(greeting)+'</p><p style="font-size:16px;line-height:1.65;margin:0 0 22px">'+esc(intro)+'</p>'+
 (address?'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f5f0;border:1px solid #dce7de;border-radius:8px;margin:0 0 24px"><tr><td style="padding:18px 20px"><div style="font-size:11px;line-height:1.5;font-weight:700;letter-spacing:1.3px;color:#527064;text-transform:uppercase">Property visited</div><div style="font-size:20px;line-height:1.4;font-weight:700;color:#173c2d;margin-top:6px;overflow-wrap:anywhere">'+esc(address)+'</div>'+(city?'<div style="font-size:14px;line-height:1.5;color:#50665c;margin-top:3px">'+esc(city)+'</div>':'')+'</td></tr></table>':'')+
 '<p style="font-size:16px;line-height:1.65;margin:0 0 24px">'+esc(details)+'</p><p style="font-size:15px;line-height:1.6;margin:0 0 12px">'+esc(closing)+'</p>'+
 '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #dfe6df"><tr><td style="padding-top:18px"><div style="font-size:19px;font-weight:700;line-height:1.4;color:#173c2d">'+esc(agent)+'</div>'+
 (brokerage?'<div style="font-size:14px;line-height:1.5;color:#52665c;margin-top:3px">'+esc(brokerage)+'</div>':'')+
 (contact.length?'<div style="font-size:14px;line-height:1.65;color:#37574a;margin-top:10px;overflow-wrap:anywhere">'+contact.map(esc).join('<br>')+'</div>':'')+
 '</td></tr></table></td></tr><tr><td style="padding:16px 30px;border-top:1px solid #e4e9e3;background:#fafbf9;font-size:12px;line-height:1.5;color:#65756c">'+esc(note)+'</td></tr></table></td></tr></table>';
 return {subject,text,html};
}
