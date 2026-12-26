'use client';
import {DnsRecords,DnsWarning,MailStatus} from './mail-design-236';
export type ReceivingSettings={prepared:boolean;approved:boolean;providerStatus:string;inboundConfigured?:boolean;dns?:{state:string;found:{exchange:string;priority:number}[];extra:{exchange:string;priority:number}[]}|null;records:{type:string;name:string;value:string;priority?:number;ttl?:string;status?:string}[]};
export default function CustomReceiving({data,busy,onAction}:{data:ReceivingSettings|null|undefined;busy:boolean;onAction:(action:string)=>void}){
 if(!data)return null;
 return <section className="rvms-card rvms-receiving">
 <div className="rvms-card-head"><div><h3>Receive email in RealVolt</h3><p>Optional. Keep your current provider unless you are ready to migrate receiving.</p></div><MailStatus status={data.approved?'approved':data.prepared?'pending':'not_configured'} label={data.approved?'Routing approved':data.prepared?'DNS setup in progress':'Not configured'}/></div>
 {data.approved&&<p className="rvms-help">Inbox routing approved. Send an external test message to confirm delivery.</p>}
 <details className="rvms-disclosure" open={data.prepared&&!data.approved}><summary><span><strong>Receiving DNS settings</strong><small>Manage the separate incoming mail setup</small></span></summary><div className="rvms-disclosure-body">
 <DnsWarning>Do not change MX records for a domain with existing email service without a migration plan. Only explicitly assigned addresses are accepted; other addresses may be discarded by the provider integration.</DnsWarning>
 {!data.prepared&&<div className="rvms-actions"><button type="button" className="btn" disabled={busy} onClick={()=>{if(confirm('I own this domain and understand that changing MX can interrupt ALL existing mail. Prepare receiving records only?'))onAction('prepareReceiving')}}>Prepare receiving DNS records</button></div>}
 {data.inboundConfigured===false&&<DnsWarning>RealVolt incoming webhook configuration is incomplete. Do not migrate your mail until the platform administrator enables receiving.</DnsWarning>}
 {data.prepared&&<><DnsRecords records={data.records}/>
 {data.dns&&<div className="rvms-card"><div className="rvms-card-head"><h4>Current root MX records</h4><MailStatus status={data.dns.state==='matched'?'verified':'pending'} label={data.dns.state==='matched'?'Matches RealVolt':data.dns.state==='conflict'?'Other mail provider detected':'Waiting for DNS'}/></div>
 {data.dns.found.length>0?<ul className="rvms-help">{data.dns.found.map(r=><li key={r.exchange+':'+r.priority}>{r.exchange} · Priority {r.priority}</li>)}</ul>:<p className="rvms-help">No current MX records could be confirmed yet.</p>}
 {data.dns.state==='conflict'&&<DnsWarning>Confirm all existing addresses have been migrated before replacing the old mail provider’s root MX records. Do not remove them if you still use that service.</DnsWarning>}
 </div>}{!data.approved&&<div className="rvms-actions"><button type="button" className="btn primary" disabled={busy||!data.records.length||data.inboundConfigured===false||!!data.dns&&data.dns.state!=='matched'} onClick={()=>{if(confirm('I have completed the DNS migration, verified all required mailboxes, and enabled receiving in Resend. Approve RealVolt Inbox routing?'))onAction('approveReceiving')}}>Verify and activate Inbox</button></div>}</>}
 </div></details></section>;
}

