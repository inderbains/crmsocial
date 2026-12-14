'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import RealVoltLogo from '../../../components/rv-brand/RealVoltLogo';
import { PILOT_ENTERED_KEY } from '../../../lib/rv-clerk-main-login-pilot';
import { getSupabase } from '../../../lib/supabase';
const UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
export default function EnterWorkspace({autoEnter=false,recovery}:{autoEnter?:boolean; recovery?:ReactNode} = {}) {
  const autoStarted = useRef(false);
  const running = useRef(false);
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  const [message,setMessage] = useState('Use a fresh Incognito window for this test.');
  async function enter() {
    if (running.current) return;
    running.current = true;
    setFailed(false); setBusy(true); setMessage('Verifying approved account…');
    try {
      const db = getSupabase();
      if (!db) throw new Error('Supabase browser configuration missing.');
      // This bridge uses the same default storage key as the existing browser client.
      const storageKey = 'sb-ilrylxpsbjxeluiuleyk-auth-token';
      let hadStoredSession: boolean;
      try { hadStoredSession = window.localStorage.getItem(storageKey) !== null; }
      catch { throw new Error('Browser session storage is unavailable. Allow site storage and retry.'); }
      const current = await db.auth.getSession();
      if (current.data.session) throw new Error('BLOCKED — an existing RealVolt session is active. Sign out of the original RealVolt account first.');
      if (current.error) {
        const missing = current.error.name === 'AuthSessionMissingError' || current.error.code === 'session_not_found';
        // A missing session is expected in a clean browser. Never ignore other errors or stale stored sessions.
        if (!missing || hadStoredSession || window.localStorage.getItem(storageKey) !== null) {
          const code = current.error.code || current.error.name || 'unknown';
          throw new Error('Session check failed (' + (/^[A-Za-z0-9_-]{1,80}$/.test(code) ? code : 'unknown') + '). No new session issued.');
        }
      }
      if (hadStoredSession || window.localStorage.getItem(storageKey) !== null) throw new Error('BLOCKED — existing or stale RealVolt session storage detected. Sign out of the original account and retry.');
      if (autoEnter) {
        try {sessionStorage.setItem(PILOT_ENTERED_KEY,'1');} catch {throw new Error('Browser tab storage is unavailable. No session issued.');}
      }
      const response = await fetch('/clerk-pilot/open-workspace/exchange/', { method: 'POST', credentials: 'same-origin', headers: { 'X-RV-Bridge': '181c2' }, cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.message === 'string' ? body.message : 'Bridge rejected.');
      if (typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string') throw new Error('Invalid session response.');
      const {data,error} = await db.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
      if (error || data.user?.id !== UID || data.session?.user.id !== UID) { await db.auth.signOut({scope:'local'}); throw new Error('Session could not be verified.'); }
      window.location.assign('/workspace/');
    } catch (e) {
      if (autoEnter) {try {sessionStorage.removeItem(PILOT_ENTERED_KEY);} catch {/* UI marker only */}}
      setMessage(e instanceof Error ? e.message : 'Workspace could not be opened.'); setBusy(false); setFailed(true); running.current=false;
    }
  }
  useEffect(()=>{
    if (!autoEnter || autoStarted.current) return;
    autoStarted.current=true;
    void enter();
    // One automatic attempt per mount; the existing button provides explicit retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[autoEnter]);
  // Keep the normal login transition quiet from first render until navigation.
  // The manual diagnostic route still shows its explicit controls.
  if (autoEnter && !failed) return <div role="status" aria-live="polite" aria-label="Signing in to RealVolt"
    style={{position:'fixed',inset:0,zIndex:10000,background:'#f6f7f2',display:'grid',placeItems:'center',padding:16,boxSizing:'border-box'}}>
    <div aria-hidden="true"><RealVoltLogo size="large"/></div>
  </div>;
  const controls = <><button type="button" disabled={busy} onClick={enter} style={{background:'#193e32',color:'white',border:0,padding:'12px 18px',borderRadius:8}}>{busy?'Opening…':autoEnter?'Try again':'Open RealVolt workspace'}</button><p role={autoEnter?'alert':'status'}>{message}</p></>;
  if (!autoEnter) return controls;
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2 style={{marginTop:0}}>Unable to open your workspace</h2>
    {controls}
    {recovery}
  </section>;
}
