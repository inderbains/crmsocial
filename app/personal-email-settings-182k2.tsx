'use client';
import CustomReceiving,{type ReceivingSettings} from './custom-receiving-182n';
import {useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type DNS={type:string;name:string;value:string;status?:string;ttl?:string;priority?:number};
type Settings={identity:{email:string;display_name:string};independent:boolean;canChoose:boolean;domain:{domain:string;token:string;state:string;email:string|null;senderState:string;enabled:boolean;records:DNS[];providerStatus:string;receiving?:ReceivingSettings|null}|null};
async function api(body?:object):Promise<Settings>{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/personal-settings/',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});const x=await r.json();if(!r.ok)throw new Error(x.error||'Email settings unavailable');return x;}
export default function PersonalEmailSettings({sender,notify,onChange}:{sender:{email:string;display_name:string};notify:(s:string)=>void;onChange:()=>void}){
 const [data,setData]=useState<Settings|null>(null),[mode,setMode]=useState<'realvolt'|'custom'>('realvolt'),[name,setName]=useState(sender.display_name),[local,setLocal]=useState(sender.email.split('@')[0]),[domain,setDomain]=useState(''),[customLocal,setCustomLocal]=useState('info'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){const x=await api();setData(x);setName(x.identity.display_name);setLocal(x.identity.email.split('@')[0]);return x;}
 useEffect(()=>{let live=true;api().then(x=>{if(live){setData(x);setName(x.identity.display_name);setLocal(x.identity.email.split('@')[0]);if(x.domain?.enabled)setMode('custom');}}).catch(e=>{if(live)setError((e as Error).message);});return()=>{live=false;};},[]);
 async function run(body:object,msg:string){if(busy)return;setBusy(true);setError('');try{await api(body);await load();onChange();notify(msg);}catch(e){setError((e as Error).message);try{await load();}catch{}}finally{setBusy(false);}}
 const d=data?.domain;
 return <section className="rvm-options"><h3>My personal email</h3>
 {error&&<p role="alert">{error}</p>}
 {!data?<><p className="rvm-subtle">Loading email settings or configuration unavailable.</p><button type="button" className="btn" onClick={()=>{setError('');void load().catch(e=>setError((e as Error).message));}}>Refresh settings</button></>:<>
 <div style={{display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(210px,1fr))'}}>
 <label style={{border:'1px solid #d5dfd9',padding:14,borderRadius:10,display:'flex',gap:10,alignItems:'center'}}><input type="radio" name="rv-mail-choice" checked={mode==='realvolt'} onChange={()=>setMode('realvolt')}/> <span><b>Use RealVolt email</b><br/><small>No DNS setup required</small></span></label>
 <label style={{border:'1px solid #d5dfd9',padding:14,borderRadius:10,display:'flex',gap:10,alignItems:'center'}}><input type="radio" name="rv-mail-choice" checked={mode==='custom'} disabled={!data.independent} onChange={()=>setMode('custom')}/> <span><b>Use my own domain</b><br/><small>{data.independent?'Verify your business domain':'Brokerage-managed domain settings below'}</small></span></label>
 </div>
 {mode==='realvolt'?<form className="rvm-form" onSubmit={e=>{e.preventDefault();void run({action:'profile',name,local:data.canChoose?local:null},'Email profile saved');}}>
 <label className="rvm-field"><span>Display name</span><input required value={name} maxLength={100} onChange={e=>setName(e.target.value)}/></label>
 <label className="rvm-field"><span>{data.canChoose?'Choose your RealVolt address':'Assigned email address'}</span><div style={{display:'flex',gap:8,alignItems:'center'}}><input value={local} readOnly={!data.canChoose} maxLength={64} onChange={e=>setLocal(e.target.value)} style={{flex:1,minWidth:0}}/><b>@realvolt.ca</b></div></label>
 <p className="rvm-subtle">{data.canChoose?'Choose an available address before sending or receiving any mail.':'Existing addresses are preserved so correspondence is not lost.'}</p><button className="btn primary" disabled={busy}>Save email settings</button>
 {d?.enabled&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:'disable'},'Custom test sender disabled')}>Disable custom test sender</button>}</form>:<div className="rvm-form">
 <p className="rvm-subtle">Custom-domain sending test only. Your normal RealVolt sender stays active until module-wide routing is enabled. Existing receiving service and MX records are not changed.</p>
 {!d?<form className="rvm-form" onSubmit={e=>{e.preventDefault();void run({action:'begin',domain},'Domain ownership record created');}}><label className="rvm-field"><span>Business domain</span><input required value={domain} onChange={e=>setDomain(e.target.value)} placeholder="yourbusiness.ca"/></label><button className="btn primary" disabled={busy}>Connect my domain</button></form>:<>
 <h4>{d.domain}</h4><p>Verification: {d.providerStatus||d.state}</p><label className="rvm-field"><span>TXT record name</span><input readOnly value="_realvolt-verify"/></label><label className="rvm-field"><span>TXT record value (keep this record)</span><input readOnly value={d.token}/></label>
 {d.state==='ownership_pending'&&<button type="button" className="btn primary" disabled={busy} onClick={()=>void run({action:'register'},'Domain registered; add sending DNS records')}>Check ownership and connect</button>}
 {['creating','review_required'].includes(d.state)&&<p>Platform review required before retrying.</p>}
 {d.records.map((r,i)=><div key={i} style={{borderTop:'1px solid #ddd',padding:12}}><b>{r.type} · {r.name}</b><p style={{overflowWrap:'anywhere'}}>{r.value}</p><small>TTL {r.ttl||'Auto'}{r.priority!=null?' · Priority '+r.priority:''} · {r.status||'Pending'}</small><button type="button" className="btn" onClick={()=>void navigator.clipboard.writeText(r.value)}>Copy value</button></div>)}
 {d.records.length>0&&<button type="button" className="btn" disabled={busy} onClick={()=>void run({action:'verify'},'Verification requested')}>Verify DNS records</button>}
 <button type="button" className="btn" disabled={busy} onClick={()=>void load().catch(e=>setError((e as Error).message))}>Refresh verification</button>
 {d.state==='verified'&&d.senderState==='none'&&<form className="rvm-form" onSubmit={e=>{e.preventDefault();void run({action:'activate',local:customLocal},'Custom test sender enabled');}}><label className="rvm-field"><span>Custom email address</span><input required value={customLocal} maxLength={64} onChange={e=>setCustomLocal(e.target.value)}/></label><p>{customLocal}@{d.domain}</p><button className="btn primary" disabled={busy}>Enable custom test sender</button></form>}
 {d.senderState==='ready'&&<><p><b>{d.email}</b> · {d.enabled?'Enabled for test delivery':'Disabled'}</p><button type="button" className="btn" disabled={busy} onClick={()=>void run(d.enabled?{action:'disable'}:{action:'activate',local:d.email?.split('@')[0]},d.enabled?'Custom test sender disabled':'Custom test sender enabled')}>{d.enabled?'Use RealVolt only':'Enable custom test sender'}</button>{d.enabled&&<button type="button" className="btn primary" disabled={busy} onClick={()=>void run({action:'test'},'Test accepted by email provider; check your verified login inbox')}>Send test email to myself</button>}</>}
 {d.senderState==='ready'&&<CustomReceiving data={d.receiving} busy={busy} onAction={action=>void run({action,confirm:true},'Receiving settings updated')}/>}
 {['creating','review_required'].includes(d.senderState)&&<p>Sender setup requires platform review.</p>}
 </>}
 </div>}
 </>}
 <p className="rvm-subtle">Email signatures can be edited in Compose. Your private mail remains separate from shared brokerage correspondence.</p></section>;
}
