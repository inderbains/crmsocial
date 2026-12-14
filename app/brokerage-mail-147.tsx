'use client';
import {useEffect,useState} from 'react';
import ManagedDomain182F from './managed-domain-182f';
import MailHistory from './mail-history-152';
import {getSupabase} from '../lib/supabase';
type Row={id:string;recipient:string;subject:string;status:string;created_at:string;sender:string};
export default function BrokerageMail({notify}:{notify:(s:string)=>void}){
 const [history,setHistory]=useState<Row[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[sender,setSender]=useState(''),[sending,setSending]=useState(false);
 async function load(){setBusy(true);try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage/',{headers:{Authorization:'Bearer '+session.access_token}});if(!r.ok)throw new Error('Brokerage history unavailable');const d=await r.json();setHistory(d.history||[]);setSender(d.connection?.email||'');setError('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function test(){setSending(true);try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session?.user.email)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'send',to:session.user.email,subject:'RealVolt brokerage sender test',body:'This is a dummy brokerage email test. No client records are included.',requestId:crypto.randomUUID(),expectedSender:sender})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Mail not confirmed');notify('Email accepted by Resend. Check your inbox.');await load();}catch(e){setError((e as Error).message);}finally{setSending(false);}}
 useEffect(()=>{void load()},[]);
 return <><ManagedDomain182F/><section className="panel"><h2>Brokerage Mail</h2><p>Shared brokerage Sent history is separate from private agent mail. Custom-domain sending and shared Inbox are not enabled yet.</p>{sender?<><p>Managed sender: <strong>{sender}</strong></p><button type="button" className="btn" disabled={sending||busy} onClick={()=>void test()}>{sending?'Sending…':'Send brokerage test email'}</button></>:<p>Managed brokerage address not assigned for this pilot.</p>}{error&&<p role="alert">{error}</p>}<MailHistory rows={history} onRefresh={load} loading={busy} limit={30} title="Brokerage Sent history"/></section></>;
}
