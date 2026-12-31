type Plan='agent'|'brokerage';
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function renderRegistrationInvite(plan:Plan,link:string,trial?:{name:string}){
 const kind=plan==='brokerage'?'brokerage':'independent agent';
 const subject='You’re invited to join RealVolt';
 const body=trial?'Hello '+trial.name+', your '+kind+' registration is ready. Use this private link to create your secure login and activate your one-month free trial. Your free month begins when your workspace is activated. No card is collected and no automatic charge is authorized. Access pauses when your trial ends unless renewed.':'Your '+kind+' registration has been approved. Create your secure login with this email address and complete your workspace setup. No payment is collected during this pilot.';
 const note='If you did not request access, ignore this message. Keep this invitation private.';
 const text=subject+'\n\n'+body+'\n\nSet up your RealVolt workspace: '+link+'\n\n'+note;
 const html='<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background:#f4f6f3;color:#193e32"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" style="max-width:600px;background:white;border:1px solid #dce4d8;border-radius:12px"><tr><td style="padding:28px;border-bottom:4px solid #193e32"><img src="https://realvolt.ca/brand/realvolt-logo.png" width="180" height="57" alt="RealVolt" style="display:block;width:180px;height:auto;max-width:100%;color:#193e32;font-weight:bold;font-size:26px"></td></tr><tr><td style="padding:28px"><h1 style="font-size:24px;line-height:1.3">'+subject+'</h1><p style="line-height:1.6">'+esc(body)+'</p><p style="margin:28px 0"><a href="'+esc(link)+'" style="display:inline-block;background:#193e32;color:white;padding:14px 22px;text-decoration:none;border-radius:8px;font-weight:bold">Set up your RealVolt workspace</a></p><p style="font-size:13px">Having trouble with the button? <a href="'+esc(link)+'" style="color:#193e32">Open invitation here</a></p><p style="font-size:13px">'+note+'</p></td></tr></table></td></tr></table>';
 return {subject,text,html};
}

