'use client';
import { SignOutButton, useAuth } from '@clerk/nextjs';
import { useCallback, useEffect, useRef, useState } from 'react';
type Contact={id:string;name:string;stage:string;fixture:boolean};
type Action='load'|'create'|'rename'|'delete';
export default function StagingWorkspace(){
  const {isLoaded,isSignedIn,sessionId,getToken}=useAuth();
  const [rows,setRows]=useState<Contact[]>([]),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [editingId,setEditingId]=useState<string|null>(null),[editName,setEditName]=useState('');
  const operation=useRef<AbortController|null>(null);
  const run=useCallback(async(action:Action,id?:string,name?:string)=>{
    if(!isLoaded||!isSignedIn||!sessionId||operation.current)return;
    const controller=new AbortController();operation.current=controller;
    setBusy(true);setMessage('');
    const timer=setTimeout(()=>{controller.abort();if(operation.current===controller){operation.current=null;setBusy(false);setConnected(false);setRows([]);setMessage('Request timed out. Refresh to check whether the action completed.');}},30000);
    try{
      const token=await getToken({skipCache:true});
      if(!token)throw new Error('TOKEN_UNAVAILABLE');
      if(controller.signal.aborted)return;
      const response=await fetch('/api/rv-clerk-staging/',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,id,name}),cache:'no-store',credentials:'omit',redirect:'error',signal:controller.signal});
      const result=await response.json();
      if(operation.current!==controller)return;
      if(!response.ok||result?.ok!==true||!Array.isArray(result.contacts))throw new Error(`HTTP ${response.status}: ${result?.code||'INVALID_RESPONSE'}`);
      if(action==='rename' && !result.contacts.some((c:Contact)=>c.id===id && c.name===name?.trim()))throw new Error('HTTP 409: RENAME_NOT_CONFIRMED');
      if(action==='rename'){setEditingId(null);setEditName('');}
      setRows(result.contacts);setConnected(true);setMessage(action==='load'?'Development CRM connected.':`Fixture ${action==='create'?'created':action==='rename'?'edited':'deleted'}.`);
    }catch(e){if(operation.current===controller){setConnected(false);setRows([]);setMessage(e instanceof Error&&/^HTTP \d{3}: [A-Z0-9_]+$/.test(e.message)?e.message:'Unable to complete development test request.');}}
    finally{clearTimeout(timer);if(operation.current===controller){operation.current=null;setBusy(false);}}
  },[isLoaded,isSignedIn,sessionId,getToken]);
  useEffect(()=>{setRows([]);setConnected(false);setBusy(false);setMessage('');setEditingId(null);setEditName('');if(isLoaded&&isSignedIn&&sessionId)void run('load');return()=>{operation.current?.abort();operation.current=null;};},[isLoaded,isSignedIn,sessionId,run]);
  return <section style={{width:'100%',background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:20,display:'grid',gap:12}}>
    <small>184B.1 • DEVELOPMENT TEST ONLY</small><h2>Clerk CRM workspace</h2><p>This screen only reads and changes marked dummy CRM contacts. It does not open the normal RealVolt workspace.</p>
    {!isLoaded?<p>Loading Clerk…</p>:!isSignedIn?<a href="/clerk-production/">Sign in through Clerk</a>:<>
      <p role="status">{busy?'Checking development workspace…':message}</p>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button disabled={busy} onClick={()=>void run('load')}>Refresh</button><button disabled={busy||!connected} onClick={()=>void run('create')}>Create dummy contact</button></div>
      {connected&&<><h3>Pilot fixtures ({rows.length}, up to 50)</h3>{rows.length===0&&<p>No contacts yet. Create a dummy contact.</p>}{rows.map(c=><article key={c.id} style={{borderTop:'1px solid #dce4d8',padding:'10px 0'}}><strong>{c.name}</strong><p>{c.stage}</p>{c.fixture&&<div style={{display:'flex',gap:8}}>{editingId===c.id?<form style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}} onSubmit={e=>{e.preventDefault();if(editName.trim() && editName.trim()!==c.name)void run('rename',c.id,editName.trim());}}><label>Dummy contact name <input value={editName} onChange={e=>setEditName(e.target.value)} maxLength={100} required disabled={busy}/></label><button type="submit" disabled={busy||!editName.trim()||editName.trim()===c.name}>Save</button><button type="button" disabled={busy} onClick={()=>{setEditingId(null);setEditName('');}}>Cancel</button></form>:<button type="button" disabled={busy} onClick={()=>{setEditingId(c.id);setEditName(c.name);}}>Edit fixture</button>}<button type="button" disabled={busy||editingId===c.id} onClick={()=>void run('delete',c.id)}>Delete fixture</button></div>}</article>)}</>}
      <SignOutButton redirectUrl="/clerk-production/"><button type="button">Sign out</button></SignOutButton>
    </>}
    <a href="/clerk-production/">Back to token verification</a><a href="/?rv_legacy_login=1">Existing workspace login</a>
  </section>;
}
