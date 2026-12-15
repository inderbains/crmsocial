'use client';
import { SignOutButton, useSession } from '@clerk/nextjs';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useState } from 'react';
import { Users, LayoutDashboard, LogOut } from 'lucide-react';
import CRM from '../../crm';
import RealVoltLogo from '../../../components/rv-brand/RealVoltLogo';
import { checkPilotAccess, requirePilotToken, PILOT_SUBJECT, PILOT_UUID } from '../../../lib/rv-clerk-workspace-184c';
const views=['Overview','All Contacts','Buyers','Sellers','Pipeline','Follow-ups'];
type Config={url:string;publishableKey:string};
export default function ClerkCRMWorkspace(config:Config){
  const {isLoaded,isSignedIn,session}=useSession();
  const getToken=useCallback(()=>session?.getToken()??Promise.resolve(null),[session]);
  if(!isLoaded) return <div className="auth"><p>Loading Clerk session…</p></div>;
  if(!isSignedIn||!session) return <div className="auth"><section className="panel"><h2>Sign in to RealVolt</h2><a className="btn primary" href="/clerk-production/">Continue with Clerk</a></section></div>;
  if(session.user.id!==PILOT_SUBJECT) return <div className="auth"><section className="panel"><h2>Account not enabled for the pilot</h2><p>Only the approved linked test account can open this screen.</p><SignOutButton redirectUrl="/clerk-production/"><button className="btn">Sign out</button></SignOutButton></section></div>;
  return <LinkedWorkspace key={session.id} {...config} sessionId={session.id} getToken={getToken}/>;
}
function LinkedWorkspace({url,publishableKey,sessionId,getToken}:Config&{sessionId:string;getToken:()=>Promise<string|null>}){
  const [db,setDb]=useState<SupabaseClient|null>(null),[status,setStatus]=useState('Verifying linked workspace…'),[attempt,setAttempt]=useState(0);
  const [view,setView]=useState('Overview'),[message,setMessage]=useState('');
  // Revoke the in-memory client on unmount. Never fall back to the old Supabase session.
  // getToken belongs to the keyed Clerk session, not a browser-supplied UUID.
  useEffect(()=>{
    let active=true;
    const client=createClient(url,publishableKey,{
      accessToken:async()=>{if(!active)throw new Error('PILOT_SESSION_CLOSED');const t=await getToken();if(!active)throw new Error('PILOT_SESSION_CLOSED');return requirePilotToken(t,sessionId);},
      global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store',signal:init?.signal??AbortSignal.timeout(12000)})}
    });
    setDb(null);setStatus('Verifying linked workspace…');
    void (async()=>{
      try{
        await checkPilotAccess(async()=>{const r=await client.rpc('rv_policy_user_uuid');if(r.error)throw new Error('IDENTITY_RPC_FAILED');return r.data;},async(table)=>{const r=await client.from(table).select('id').neq('user_id',PILOT_UUID).limit(1);if(r.error)throw new Error('CRM_PERMISSION_CHECK_FAILED');return r.data;});
        if(active){setDb(client);setStatus('');}
      }catch(e){if(active)setStatus(e instanceof Error&&/^[A-Z_]+$/.test(e.message)?e.message:'WORKSPACE_CONNECTION_FAILED');}
    })();
    return()=>{active=false;};
  },[url,publishableKey,sessionId,getToken,attempt]);
  useEffect(()=>{if(!message)return;const timer=setTimeout(()=>setMessage(''),5000);return()=>clearTimeout(timer);},[message]);
  return <><aside><div className="logo"><RealVoltLogo size="small"/></div><div className="workspace"><LayoutDashboard size={18}/> My workspace</div><div className="small">CRM</div><nav>{views.map(v=><button key={v} className={view===v?'active':''} onClick={()=>setView(v)} disabled={!db}><span className="navicon"><Users size={16}/></span>{v}</button>)}</nav><div className="aside-bottom"><SignOutButton redirectUrl="/clerk-production/"><button className="btn"><LogOut size={16}/> Sign out</button></SignOutButton></div></aside><main><header><div className="crumb">My workspace / CRM</div><SignOutButton redirectUrl="/clerk-production/"><button className="btn">Sign out</button></SignOutButton></header><div className="notice" style={{marginBottom:20}}><strong>184C · Linked test account only.</strong> This is the existing RealVolt CRM, including contacts, tasks, notes and pipeline. Use dummy data only. Transactions, SignVolt, email, accounting and the normal login are not switched over yet.</div>{db?<CRM database={db} disableExternalCommunications userId={PILOT_UUID} view={view} notify={setMessage}/>:<section className="panel" role="status"><h2>{status}</h2><button className="btn" onClick={()=>setAttempt(n=>n+1)}>Retry connection</button></section>}<div style={{marginTop:22}}><a href="/clerk-production/workspace/">Return to dummy contact test</a></div></main>{message&&<div className="toast" role="status">{message}</div>}</>;
}
