'use client';
import {useEffect,useState} from 'react';
import ManagedDomain182F from './managed-domain-182f';
import MailHistory from './mail-history-152';
import {getSupabase} from '../lib/supabase';
type Row={id:string;recipient:string;subject:string;status:string;created_at:string;sender:string};
export default function BrokerageMail({notify}:{notify:(s:string)=>void}){
 const [history,setHistory]=useState<Row[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setBusy(true);try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage',{headers:{Authorization:'Bearer '+session.access_token}});if(!r.ok)throw new Error('Brokerage history unavailable');const d=await r.json();setHistory(d.history||[]);setError('');}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 useEffect(()=>{void load()},[]);
 return <><ManagedDomain182F/><section className="panel"><h2>Brokerage Mail</h2><p>Shared brokerage history is separate from private agent mail. Custom-domain sending and shared Inbox are not enabled yet.</p>{error&&<p role="alert">{error}</p>}<MailHistory rows={history} onRefresh={load} loading={busy} limit={30} title="Existing brokerage sending history"/></section></>;
}
