'use client';
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type Identity={id:string;email:string;display_name:string;kind:'personal'|'brokerage'};
type Pilot={enabled:boolean;from?:string;to?:string;identities?:Identity[];identityError?:boolean};
async function request(method:'GET'|'POST',identityId:string|null=null){
 const session=(await getSupabase()?.auth.getSession())?.data.session;
 if(!session)throw new Error('Sign in again');
 const r=await fetch('/api/rv-mail/resend-test/',{method,headers:{Authorization:'Bearer '+session.access_token,...(method==='POST'?{'Content-Type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({identityId})}:{}),cache:'no-store'});
 const data=await r.json();if(!r.ok)throw new Error(data.error||'Resend test unavailable');return data;
}
export default function ResendPilot182({onSent}:{onSent:()=>void}){
 const [pilot,setPilot]=useState<Pilot|null>(null),[selected,setSelected]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const inFlight=useRef(false);
 useEffect(()=>{let active=true;request('GET').then(v=>{if(active){setPilot(v);setSelected(v.identities?.[0]?.id||'');}}).catch(()=>{});return()=>{active=false}},[]);
 if(!pilot?.enabled)return null;
 const current=pilot.identities?.find(i=>i.id===selected);const from=current?.email||pilot.from;
 async function send(){if(inFlight.current||!confirm('Send one test email from '+from+' to your verified account address?'))return;inFlight.current=true;setBusy(true);setMessage('');try{const result=await request('POST',selected||null);setMessage(result.status==='accepted'?'Accepted by Resend. Check your inbox. Email ID: '+result.providerId:result.status==='failed'?'Resend rejected the test (HTTP '+result.httpStatus+'). Check configuration.':'Delivery uncertain. Check the Resend dashboard before retrying.');onSent();}catch(e){setMessage((e as Error).message+' Check Resend before retrying if the request was submitted.');}finally{inFlight.current=false;setBusy(false);}}
 return <div className="panel" style={{marginBottom:16}}><h3>RealVolt managed email — sender identity test</h3><label htmlFor="rv182d-sender">Send from</label><select id="rv182d-sender" value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setMessage('');}} style={{display:'block',width:'100%',maxWidth:420,margin:'8px 0'}}><option value="">RealVolt system — {pilot.from}</option>{pilot.identities?.map(i=><option key={i.id} value={i.id}>{i.display_name} — {i.email} ({i.kind})</option>)}</select>{pilot.identityError&&<p role="alert">Managed identity registry unavailable. Check SQL installation.</p>}<p>To: {pilot.to} (your verified account)</p><button type="button" className="btn primary" disabled={busy} onClick={()=>void send()}>{busy?'Sending…':'Send Resend test email'}</button>{message&&<p role="status">{message}</p>}<p className="hint">Pilot only. These addresses send mail; they are not inboxes. Client workflows are not switched over yet.</p></div>;
}
