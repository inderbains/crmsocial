'use client';
import { useState } from 'react';
import { getSupabase } from '../../../lib/supabase';
type Check = { label: string; result: string };
export default function WorkspaceCheck() {
  const [message,setMessage] = useState('Sign in to the original RealVolt account and the linked Clerk account in this same browser.');
  const [checks,setChecks] = useState<Check[]>([]);
  const [busy,setBusy] = useState(false);
  async function run() {
    setBusy(true); setChecks([]); setMessage('Checking sessions and read permissions…');
    try {
      const db = getSupabase();
      if (!db) { setMessage('Original RealVolt authentication is not configured.'); return; }
      const {data,error} = await db.auth.getSession();
      if (error || !data.session?.access_token) { setMessage('Sign in through the original RealVolt login first.'); return; }
      const response = await fetch('/clerk-pilot/workspace-check/run/', {
        method:'POST', credentials:'same-origin', cache:'no-store',
        headers:{'Content-Type':'application/json'},
        body: JSON.stringify({legacyToken:data.session.access_token}),
      });
      const result = await response.json();
      setMessage(typeof result.message === 'string' ? result.message : 'Diagnostic unavailable.');
      if (Array.isArray(result.checks)) setChecks(result.checks);
    } catch { setMessage('Diagnostic unavailable. Refresh and try again.'); }
    finally { setBusy(false); }
  }
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2>RealVolt 181B.8 — Workspace read test</h2>
    <p>Dual-session test only. No new workspace session or write access granted.</p>
    <button type="button" disabled={busy} onClick={run} style={{background:'#193e32',color:'white',border:0,borderRadius:8,padding:'12px 18px',cursor:busy?'wait':'pointer'}}>{busy?'Checking…':'Run workspace test'}</button>
    <p role="status" style={{marginTop:16}}>{message}</p>
    {checks.length>0 && <div>{checks.map(c=><div key={c.label} style={{display:'flex',justifyContent:'space-between',gap:12,padding:'10px 0',borderBottom:'1px solid #e7eddf'}}><span>{c.label}</span><b>{c.result}</b></div>)}</div>}
    <p style={{marginTop:16}}><a href="/clerk-pilot/">Return to Clerk pilot</a></p>
  </section>;
}
