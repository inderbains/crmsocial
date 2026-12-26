'use client';
import {useState} from 'react';
import {DnsRecords,DnsWarning,MailStatus} from './mail-design-236';
export type ReceivingSettings={prepared:boolean;approved:boolean;providerStatus:string;inboundConfigured?:boolean;dns?:{state:string;found:{exchange:string;priority:number}[];extra:{exchange:string;priority:number}[]}|null;records:{type:string;name:string;value:string;priority?:number;ttl?:string;status?:string}[]};
export default function CustomReceiving({data,busy,onAction}:{data:ReceivingSettings|null|undefined;busy:boolean;onAction:(action:string)=>void}){
 const [consent,setConsent]=useState(false);
 if(!data)return null;
 const ready=data.prepared&&data.inboundConfigured===true&&data.dns?.state==='matched'&&data.records.length>0&&data.records.every(r=>r.status==='verified');
 return <section className="rvms-card rvms-receiving">
 <div className="rvms-card-head"><div><h3>Receive email in RealVolt</h3><p>Route incoming office and agent mail into RealVolt.</p></div><MailStatus status={data.approved?'approved':data.prepared?'pending':'not_configured'} label={data.approved?'Routing approved':ready?'Ready to activate':data.prepared?'DNS setup in progress':'Not configured'}/></div>
 {data.approved&&<p className="rvms-help">Inbox routing approved. Send an external test message to confirm delivery.</p>}
 <details className="rvms-disclosure" open={!data.approved}><summary><span><strong>Receiving DNS settings</strong><small>Manage the separate incoming mail setup</small></span></summary><div className="rvms-disclosure-body">
 <DnsWarning>Do not change MX records for a domain with existing email service without a migration plan. Only explicitly assigned addresses are accepted; other addresses may be discarded by the provider integration.</DnsWarning>
 {!data.prepared&&<div className="rvms-actions"><button type="button" className="btn" disabled={busy} onClick={()=>onAction('prepareReceiving')}>Show receiving DNS records</button></div>}
 {data.inboundConfigured===false&&<DnsWarning>RealVolt incoming webhook configuration is incomplete. Do not migrate your mail until the platform administrator enables receiving.</DnsWarning>}
 {data.prepared&&<><DnsRecords records={data.records}/>
 {data.dns&&<div className="rvms-card"><div className="rvms-card-head"><h4>Current root MX records</h4><MailStatus status={data.dns.state==='matched'?'verified':'pending'} label={data.dns.state==='matched'?'Matches RealVolt':data.dns.state==='conflict'?'Other mail provider detected':'Waiting for DNS'}/></div>
 {data.dns.found.length>0?<ul className="rvms-help">{data.dns.found.map(r=><li key={r.exchange+':'+r.priority}>{r.exchange} · Priority {r.priority}</li>)}</ul>:<p className="rvms-help">No current MX records could be confirmed yet.</p>}
 {data.dns.state==='conflict'&&<DnsWarning>Confirm all existing addresses have been migrated before replacing the old mail provider’s root MX records. Do not remove them if you still use that service.</DnsWarning>}
 </div>}{!data.approved&&<div className="rvm-form">
 <label className="rvm-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> All required addresses are assigned and I am ready to receive this domain's mail in RealVolt.</label>
 {ready&&<div className="rvms-success"><strong>DNS verified. Ready to activate.</strong></div>}
 <div className="rvms-actions"><button type="button" className="btn primary" disabled={busy||!consent||!data.records.length||data.inboundConfigured!==true||data.dns?.state!=='matched'} onClick={()=>onAction('approveReceiving')}>{busy?'Checking…':'Verify and activate Inbox'}</button></div>
 </div>}</>}
 </div></details></section>;
}


