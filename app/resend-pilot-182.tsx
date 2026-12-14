'use client';
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type Pilot={enabled:boolean;from?:string;to?:string};
async function request(method:'GET'|'POST'){
 const session=(await getSupabase()?.auth.getSession())?.data.session;
 if(!session)throw new Error('Sign in again');
 const r=await fetch('/api/rv-mail/resend-test/',{method,headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'});
 const data=await r.json();if(!r.ok)throw new Error(data.error||'Resend test unavailable');return data;
}
export default function ResendPilot182({onSent}:{onSent:()=>void}){
 const [pilot,setPilot]=useState<Pilot|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');const inFlight=useRef(false);
 useEffect(()=>{let active=true;request('GET').then(v=>{if(active)setPilot(v)}).catch(()=>{});return()=>{active=false}},[]);
 if(!pilot?.enabled)return null;
 async function send(){if(inFlight.current||!confirm('Send one test email to your verified account address?'))return;inFlight.current=true;setBusy(true);setMessage('');try{const result=await request('POST');setMessage(result.status==='accepted'?'Accepted by Resend. Check your inbox and spam folder. Email ID: '+result.providerId:result.status==='failed'?'Resend rejected the test (HTTP '+result.httpStatus+'). Check the Resend dashboard and configuration.':'Delivery uncertain. Check the Resend dashboard before retrying.');onSent();}catch(e){setMessage((e as Error).message+' Check Resend before retrying if the request was submitted.');}finally{inFlight.current=false;setBusy(false);}}
 return <div className="panel" style={{marginBottom:16}}><h3>RealVolt managed email — connection test</h3><p>From: <b>{pilot.from}</b></p><p>To: {pilot.to} (your verified account)</p><button type="button" className="btn primary" disabled={busy} onClick={()=>void send()}>{busy?'Sending…':'Send Resend test email'}</button>{message&&<p role="status">{message}</p>}<p className="hint">Test only. Client email workflows are not switched over yet.</p></div>;
}
