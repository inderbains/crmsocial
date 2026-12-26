'use client';
import CustomReceiving,{type ReceivingSettings} from './custom-receiving-182n';
import {useEffect,useState,useRef} from 'react';
import {Mail,Globe2,RefreshCw,LockKeyhole} from 'lucide-react';
import {DnsRecords,DnsWarning,DomainSummary,MailStatus} from './mail-design-236';
import {getSupabase} from '../lib/supabase';
type DNS={type:string;name:string;value:string;status?:string;ttl?:string;priority?:number};
type Settings={identity:{email:string;display_name:string};independent:boolean;canChoose:boolean;agentDomain?:{brokerage:string;domain:string|null;email:string|null;enabled:boolean;ready:boolean;receivingApproved:boolean}|null;domain:{domain:string;token:string;state:string;email:string|null;senderState:string;enabled:boolean;records:DNS[];providerStatus:string;receiving?:ReceivingSettings|null}|null};
async function api(body?:object):Promise<Settings>{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/personal-settings/',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});const x=await r.json();if(!r.ok)throw new Error(x.error||'Email settings unavailable');return x;}
export default function PersonalEmailSettings({sender,notify,onChange,refreshKey=0}:{refreshKey?:number;sender:{email:string;display_name:string};notify:(s:string)=>void;onChange:()=>void}){
 const revision=useRef(0);
 const [data,setData]=useState<Settings|null>(null),[mode,setMode]=useState<'realvolt'|'custom'>('realvolt'),[name,setName]=useState(sender.display_name),[local,setLocal]=useState(sender.email.split('@')[0]),[domain,setDomain]=useState(''),[customLocal,setCustomLocal]=useState('info'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refreshing,setRefreshing]=useState(false);
 async function load(){const x=await api();setData(x);setName(x.identity.display_name);setLocal(x.identity.email.split('@')[0]);return x;}
 useEffect(()=>{let live=true;api().then(x=>{if(live){setData(x);setName(x.identity.display_name);setLocal(x.identity.email.split('@')[0]);if(x.domain?.enabled||x.agentDomain?.enabled)setMode('custom');}}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[]);
 async function run(body:object,msg:string){if(busy)return;revision.current++;setBusy(true);setError('');try{await api(body);await load();onChange();notify(msg);}catch(e){setError((e as Error).message);try{await load();}catch{}}finally{setBusy(false);}}
 // Refresh only the server-owned assignment state. Never overwrite a partially edited profile.
 useEffect(()=>{let live=true;let pending=false;
  async function refreshAssignment(){if(pending||busy||document.visibilityState==='hidden')return;pending=true;const version=revision.current;try{const x=await api();if(live&&revision.current===version)setData(x);}catch{}finally{pending=false;}}
  function onFocus(){void refreshAssignment();}
  if(refreshKey>0)void refreshAssignment();
  window.addEventListener('focus',onFocus);document.addEventListener('visibilitychange',onFocus);
  const timer=window.setInterval(()=>void refreshAssignment(),30000);
  return()=>{live=false;window.clearInterval(timer);window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onFocus);};
 },[refreshKey,busy]);
 async function refresh(){setRefreshing(true);const version=revision.current;try{const x=await api();if(revision.current===version){setData(x);setError('');}}catch(e){setError((e as Error).message);}finally{setRefreshing(false);}}
 const d=data?.domain;const a=data?.agentDomain;
 const customActive=!!(a?.enabled||d?.enabled);
 return <section className="rvms-personal"><div className="rvms-card-head"><div><h3>My personal email</h3><p>Choose your sending address and manage your private mailbox.</p></div><button type="button" className="btn" disabled={refreshing||busy} onClick={()=>void refresh()}><RefreshCw size={15}/> {refreshing?'Refreshing…':'Refresh settings'}</button></div>
 {error&&<p role="alert">{error}</p>}
 {!data?<div className="rvms-card rvms-empty-small">Loading email settings or configuration unavailable.</div>:<>
 <div className="rvms-domain-summary"><div className="rvms-domain-mark"><Mail size={25}/></div><div className="rvms-domain-info"><span className="rvms-caption">Current sending choice</span><h3>{customActive?(a?.email||d?.email||data.identity.email):data.identity.email}</h3><div className="rvms-status-line"><MailStatus status="active" label={customActive?'Custom address selected':'RealVolt selected'}/>{a?.email&&!a.enabled&&<span>Brokerage address ready to select</span>}</div></div></div>
 <div className="rvms-choice-grid">
 <label className={'rvms-choice'+(mode==='realvolt'?' rvms-chosen':'')}><input type="radio" name="rv-mail-choice" checked={mode==='realvolt'} onChange={()=>setMode('realvolt')}/><Mail size={20}/><span><b>RealVolt email</b><small>{data.identity.email}</small><small>No DNS setup required</small></span>{!customActive&&<MailStatus status="active" label="Selected"/>}</label>
 <label className={'rvms-choice'+(mode==='custom'?' rvms-chosen':'')+(!data.independent&&!a?.email?' rvms-choice-disabled':'')}><input type="radio" name="rv-mail-choice" checked={mode==='custom'} disabled={!data.independent&&!a?.email} onChange={()=>setMode('custom')}/><Globe2 size={20}/><span><b>{data.independent?'Use my own domain':'Use brokerage domain'}</b><small>{data.independent?(d?.email||'Connect a business domain'):a?.email||'Awaiting administrator assignment'}</small><small>{a?.email&&!a.enabled?'Select this option to activate your address.':data.independent?'Verify and manage your domain.':'Your own private brokerage mailbox.'}</small></span>{customActive&&<MailStatus status="active" label="Selected"/>}</label>
 </div>
 {a?.email&&!a.enabled&&a.ready&&<div className="rvms-success"><Globe2 size={19}/><div><strong>New brokerage address assigned</strong><p>{a.email} is ready to use.</p></div><button type="button" className="btn primary" disabled={busy} onClick={()=>{setMode('custom');void run({action:'enableBrokerageAddress'},'Brokerage-domain personal address selected');}}>Use this address</button></div>}
 <div className="rvms-card">
 {mode==='realvolt'?<form className="rvm-form" onSubmit={e=>{e.preventDefault();void run({action:'profile',name,local:data.canChoose?local:null},'Email profile saved');}}>
 <div className="rvms-card-head"><h3>Personal profile</h3></div><label className="rvm-field"><span>Display name</span><input required value={name} maxLength={100} onChange={e=>setName(e.target.value)}/></label>
 <label className="rvm-field"><span>{data.canChoose?'Choose your RealVolt address':'Assigned email address'}</span><div className="rvms-email-field"><input value={local} readOnly={!data.canChoose} maxLength={64} onChange={e=>setLocal(e.target.value)} style={{flex:1,minWidth:0}}/><span>@realvolt.ca</span></div></label>
 <p className="rvm-subtle">{data.canChoose?'Choose an available address before sending or receiving any mail.':'Existing addresses are preserved so correspondence is not lost.'}</p><div className="rvms-actions"><button className="btn primary" disabled={busy}>Save email settings</button></div>
 {a?.enabled&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:'disableBrokerageAddress'},'RealVolt sending address selected')}>Use RealVolt only</button>}{d?.enabled&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:'disable'},'Custom test sender disabled')}>Disable custom test sender</button>}</form>:!data.independent?<div className="rvm-form">
 <h4>{a?.brokerage||'Your brokerage'}</h4>
 {a?.email?<><p><b>{a.email}</b> · {a.enabled?'Selected for sending':'Assigned, not selected'}</p><p className="rvm-subtle">{a.ready?'Use this private address for new emails and automated follow-ups.':'Sending setup is not currently verified. Contact your brokerage administrator.'}</p><button type="button" className="btn primary" disabled={busy||(!a.enabled&&!a.ready)} onClick={()=>void run({action:a.enabled?'disableBrokerageAddress':'enableBrokerageAddress'},a.enabled?'RealVolt sending address selected':'Brokerage-domain personal address selected')}>{a.enabled?'Use RealVolt only':'Use this email address'}</button><p className="rvm-subtle">{a.receivingApproved?'Receiving approved for this domain; incoming messages require valid DNS routing.':'Receiving is not yet approved. Your brokerage administrator must complete receiving setup.'} Your existing RealVolt mailbox and private messages remain available. Previously scheduled emails retain their original sender and may need review after changing addresses.</p></>:<p>Ask your brokerage administrator to assign a personal email on the verified brokerage domain.</p>}
 </div>:<div className="rvm-form">
 <p className="rvm-subtle">Custom-domain sending test only. Your normal RealVolt sender stays active until module-wide routing is enabled. Existing receiving service and MX records are not changed.</p>
 {!d?<form className="rvm-form" onSubmit={e=>{e.preventDefault();void run({action:'begin',domain},'Domain ownership record created');}}><label className="rvm-field"><span>Business domain</span><input required value={domain} onChange={e=>setDomain(e.target.value)} placeholder="yourbusiness.ca"/></label><button className="btn primary" disabled={busy}>Connect my domain</button></form>:<>
 <DomainSummary domain={d.domain} status={d.providerStatus||d.state} records={d.records}/><h4>Ownership record</h4><DnsRecords records={[{type:"TXT",name:"_realvolt-verify",value:d.token,status:d.state==="ownership_pending"?"pending":d.state==="verified"?"verified":"registered"}]}/>
 {d.state==='ownership_pending'&&<button type="button" className="btn primary" disabled={busy} onClick={()=>void run({action:'register'},'Domain registered; add sending DNS records')}>Check ownership and connect</button>}
 {['creating','review_required'].includes(d.state)&&<p>Platform review required before retrying.</p>}
 {!!d.records.length&&<><h4>Sending records</h4><DnsWarning>Keep existing root MX records unchanged until a receiving migration is approved.</DnsWarning><DnsRecords records={d.records}/></>}
 {d.records.length>0&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:'verify'},'Verification requested')}>Verify DNS records</button>}
 <button type="button" className="btn" disabled={busy} onClick={()=>void load().catch(e=>setError((e as Error).message))}>Refresh verification</button>
 {d.state==='verified'&&d.senderState==='none'&&<form className="rvm-form" onSubmit={e=>{e.preventDefault();void run({action:'activate',local:customLocal},'Custom test sender enabled');}}><label className="rvm-field"><span>Custom email address</span><input required value={customLocal} maxLength={64} onChange={e=>setCustomLocal(e.target.value)}/></label><p>{customLocal}@{d.domain}</p><button className="btn primary" disabled={busy}>Enable custom test sender</button></form>}
 {d.senderState==='ready'&&<><p><b>{d.email}</b> · {d.enabled?'Enabled for test delivery':'Disabled'}</p><button type="button" className="btn" disabled={busy} onClick={()=>void run(d.enabled?{action:'disable'}:{action:'activate',local:d.email?.split('@')[0]},d.enabled?'Custom test sender disabled':'Custom test sender enabled')}>{d.enabled?'Use RealVolt only':'Enable custom test sender'}</button>{d.enabled&&<button type="button" className="btn primary" disabled={busy} onClick={()=>void run({action:'test'},'Test accepted by email provider; check your verified login inbox')}>Send test email to myself</button>}</>}
 {d.senderState==='ready'&&<CustomReceiving data={d.receiving} busy={busy} onAction={action=>void run({action,confirm:true},'Receiving settings updated')}/>}
 {['creating','review_required'].includes(d.senderState)&&<p>Sender setup requires platform review.</p>}
 </>}
 </div>}
 </div></>}
 <div className="rvms-privacy"><LockKeyhole size={16}/> Private email remains separate from shared brokerage correspondence. Edit signatures in Compose.</div></section>;
}


