'use client';
import BrokerageAgentAddresses from './brokerage-agent-addresses-235';
import CustomReceiving,{type ReceivingSettings} from './custom-receiving-182n';
import {DnsRecords,DnsWarning,DomainSummary,MailStatus,type DnsRecord} from './mail-design-236';
import {useEffect,useState} from 'react';
import {Globe2,RefreshCw} from 'lucide-react';
import {getSupabase} from '../lib/supabase';
type Data={enabled:boolean;domain?:string|null;state?:string;token?:string;records?:DnsRecord[];providerStatus?:string;receiving?:ReceivingSettings|null;custom?:{email:string;status:string;enabled:boolean}|null};
async function api(body?:object):Promise<Data>{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/domains',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const x=await r.json();if(!r.ok)throw new Error(x.error||'Domain settings unavailable');return x;}
export default function ManagedDomain182F({onChange=()=>{},section='domain'}:{onChange?:()=>void;section?:'domain'|'agents'|'receiving'}={}){
 const [data,setData]=useState<Data|null>(null),[domain,setDomain]=useState(''),[local,setLocal]=useState('info'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 async function load(){setLoading(true);try{setData(await api());setError('');}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 useEffect(()=>{void load()},[]);
 async function action(body:object){if(busy)return;setBusy(true);setError('');try{await api(body);await load();onChange();}catch(e){const msg=(e as Error).message;await load();setError(msg);}finally{setBusy(false);}}
 const records=data?.records||[],status=data?.providerStatus||data?.state||'not_started',verified=data?.state==='verified'&&status==='verified',working=busy||loading;
 const refresh=<button type="button" className="btn rvms-secondary" disabled={working} onClick={()=>void load()}><RefreshCw size={15}/> {loading?'Refreshing…':'Refresh status'}</button>;
 return <section className="rvms-domain">
 <div className="rvms-card-head"><div><h3>{section==='agents'?'Agent addresses':section==='receiving'?'Incoming mail':'Custom domain'}</h3><p>{section==='agents'?'Assign each agent a private business email.':section==='receiving'?'Receive mail for the office and assigned agents.':'Connect and verify your business domain.'}</p></div>{refresh}</div>
 {error&&<div className="rvms-error" role="alert">{error}</div>}
 {!data?.enabled?<div className="rvms-card rvms-empty-small"><Globe2 size={24}/><b>{loading?'Loading domain settings…':'Domain settings unavailable'}</b></div>:!data.domain?<div className="rvms-card rvms-start"><div className="rvms-domain-mark"><Globe2 size={26}/></div><h3>Connect your business domain</h3><p>Keep your existing website and email service. Verify ownership before setting up sending.</p><form className="rvm-form" onSubmit={e=>{e.preventDefault();void action({action:'begin',domain})}}><label className="rvm-field"><span>Business domain</span><input required value={domain} onChange={e=>setDomain(e.target.value)} placeholder="yourbrokerage.ca"/></label><div className="rvms-actions"><button className="btn primary" disabled={working}>Connect domain</button></div></form></div>:<>
 <DomainSummary domain={data.domain} status={status} records={records}/>
 {section==='domain'&&<>
 {(data.state==='verified'||data.custom)&&<section className="rvms-card">
 <div className="rvms-card-head"><div><h3>Brokerage sending address</h3><p>Used for shared office and lawyer correspondence.</p></div>{data.custom?.status==='ready'&&<MailStatus status={data.custom.enabled?'active':'disabled'}/>}</div>
 {data.custom?.status==='ready'?<><div className="rvms-address-display">{data.custom.email}</div><p className="rvms-help">{data.receiving?.approved?'Incoming mail is routed to the shared office Inbox.':'Sending is ready. Enable incoming mail in the Incoming mail tab.'}</p><p className="rvms-help">Choose your active sender in Office address.</p></>:data.custom?<p className="rvms-help">Sender setup requires platform review before retrying.</p>:<form className="rvm-form" onSubmit={e=>{e.preventDefault();void action({action:'activateSender',local})}}><label className="rvm-field"><span>Mailbox name</span><div className="rvms-email-field"><input required value={local} onChange={e=>setLocal(e.target.value)} maxLength={64}/><span>@{data.domain}</span></div></label><div className="rvms-actions"><button className="btn primary" disabled={working}>Activate business email</button></div></form>}
 </section>}
 <details className="rvms-card rvms-disclosure" open={!verified}><summary><span><strong>DNS configuration</strong><small>{verified?'Verified records and ownership information':'Add the required records at your domain provider'}</small></span>{verified&&<MailStatus status="verified"/>}</summary><div className="rvms-disclosure-body">
 <h4>Ownership record</h4><p className="rvms-help">Add and retain this TXT record at your domain provider.</p>
 <DnsRecords records={[{type:'TXT',name:'_realvolt-verify',value:data.token||'',status:data.state==='ownership_pending'?'pending':data.state==='verified'?'verified':'registered'}]}/>
 {data.state==='ownership_pending'&&<div className="rvms-actions"><button type="button" className="btn primary" disabled={working} onClick={()=>void action({action:'register'})}>Check ownership and connect</button></div>}
 {(data.state==='creating'||data.state==='review_required')&&<DnsWarning>Platform review is required before retrying.</DnsWarning>}
 {!!records.length&&<><h4>Sending records</h4><DnsWarning>Do not change existing root MX records. If a record conflicts, stop and contact support.</DnsWarning><DnsRecords records={records}/><div className="rvms-actions"><button type="button" className="btn primary" disabled={working} onClick={()=>void action({action:'verify'})}>{busy?'Checking…':'Verify DNS records'}</button></div></>}
 </div></details></>}
 {section==='agents'&&(verified&&data.custom?.status==='ready'?<BrokerageAgentAddresses onChange={onChange}/>:<div className="rvms-card">Connect and verify the custom domain and office address first.</div>)}
 {section==='receiving'&&(data.custom?.status==='ready'&&data.receiving?<CustomReceiving data={data.receiving} busy={working} onRefresh={()=>void load()} onAction={actionName=>void action({action:actionName,confirm:true})}/>:<div className="rvms-card">Complete the custom domain and office address setup first. If already configured, refresh status.</div>)}
 </>}
 </section>;
}


