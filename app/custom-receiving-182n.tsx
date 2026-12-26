'use client';
import {useEffect,useRef} from 'react';
import {DnsRecords,DnsWarning,MailStatus} from './mail-design-236';
export type ReceivingSettings={prepared:boolean;approved:boolean;providerStatus:string;inboundConfigured?:boolean;dns?:{state:string;found:{exchange:string;priority:number}[];extra:{exchange:string;priority:number}[]}|null;records:{type:string;name:string;value:string;priority?:number;ttl?:string;status?:string}[]};
export const receivingCanAutoCheck=(data:ReceivingSettings|null|undefined)=>!!(data?.prepared&&!data.approved&&data.inboundConfigured===true&&data.dns?.state==='matched'&&data.records.length);
export default function CustomReceiving({data,busy,onAction,onRefresh}:{data:ReceivingSettings|null|undefined;busy:boolean;onAction:(action:string)=>void;onRefresh?:()=>void}){
 const lastAttempt=useRef(0);
 const current=useRef({data,busy,onAction,onRefresh});
 useEffect(()=>{current.current={data,busy,onAction,onRefresh};},[data,busy,onAction,onRefresh]);
 const waiting=!!(data?.prepared&&!data.approved),canCheck=receivingCanAutoCheck(data);
 useEffect(()=>{
  if(!waiting)return;
  function tick(refresh:boolean){
   const x=current.current;
   if(x.busy||document.visibilityState==='hidden')return;
   if(receivingCanAutoCheck(x.data)&&Date.now()-lastAttempt.current>=120000){
    lastAttempt.current=Date.now();x.onAction('approveReceiving');
   }else if(refresh)x.onRefresh?.();
  }
  // Immediately check on a verified MX match, but limit automatic provider
  // operations to once every two minutes and status polling to a visible page.
  tick(false);
  const timer=window.setInterval(()=>tick(true),30000);
  const focus=()=>tick(true);
  window.addEventListener('focus',focus);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',focus);};
 },[waiting,canCheck,busy]);
 if(!data)return null;
 return <section className="rvms-card rvms-receiving">
 <div className="rvms-card-head"><div><h3>Receive email in RealVolt</h3><p>Route incoming office and agent mail into RealVolt.</p></div><MailStatus status={data.approved?'approved':data.prepared?'pending':'not_configured'} label={data.approved?'Receiving active':canCheck?'Verifying automatically':data.prepared?'Waiting for DNS':'Not configured'}/></div>
 {data.approved&&<p className="rvms-help">Incoming mail is enabled for your assigned addresses.</p>}
 <details className="rvms-disclosure" open={!data.approved}><summary><span><strong>Receiving DNS settings</strong><small>{data.approved?'Verified records':'Add the MX record at your DNS provider'}</small></span></summary><div className="rvms-disclosure-body">
 <DnsWarning>Only change your root MX records after all required email addresses have been assigned in RealVolt. Replacing an existing mail provider's MX records routes all domain mail to RealVolt. Unassigned addresses cannot receive messages.</DnsWarning>
 {!data.prepared&&<div className="rvms-actions"><button type="button" className="btn" disabled={busy||data.inboundConfigured===false} onClick={()=>onAction('prepareReceiving')}>Set up incoming mail</button></div>}
 {data.inboundConfigured===false&&<DnsWarning>RealVolt incoming webhook configuration is incomplete. Do not migrate your mail until the platform administrator enables receiving.</DnsWarning>}
 {data.prepared&&<><DnsRecords records={data.records}/>
 {data.dns&&<div className="rvms-card"><div className="rvms-card-head"><h4>Current root MX records</h4><MailStatus status={data.dns.state==='matched'?'verified':'pending'} label={data.dns.state==='matched'?'Matches RealVolt':data.dns.state==='conflict'?'Other mail provider detected':'Waiting for DNS'}/></div>
 {data.dns.found.length>0?<ul className="rvms-help">{data.dns.found.map(r=><li key={r.exchange+':'+r.priority}>{r.exchange} · Priority {r.priority}</li>)}</ul>:<p className="rvms-help">No current MX records could be confirmed yet.</p>}
 {data.dns.state==='conflict'&&<DnsWarning>Incoming mail will not activate while another mail provider's root MX records remain active.</DnsWarning>}
 </div>}
 {!data.approved&&<p className="rvms-help" role="status">{canCheck?'Correct MX records detected. RealVolt is completing verification automatically.':'RealVolt will activate incoming mail automatically once the required DNS records are verified.'}</p>}</>}
 </div></details></section>;
}
