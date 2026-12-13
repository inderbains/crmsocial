'use client';
import { useState } from 'react';
import { getSupabase } from '../../../lib/supabase';
const UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
export default function EnterWorkspace() {
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('Use a fresh Incognito window for this test.');
  async function enter() {
    if (busy) return;
    setBusy(true); setMessage('Verifying approved account…');
    try {
      const db = getSupabase();
      if (!db) throw new Error('Supabase browser configuration missing.');
      const current = await db.auth.getSession();
      if (current.error || current.data.session) throw new Error('An old RealVolt session exists or could not be checked. Use a new Incognito window with no legacy login.');
      const response = await fetch('/clerk-pilot/open-workspace/exchange/', { method: 'POST', credentials: 'same-origin', headers: { 'X-RV-Bridge': '181c2' }, cache: 'no-store' });
      const body = await response.json();
      if (!response.ok) throw new Error(typeof body.message === 'string' ? body.message : 'Bridge rejected.');
      if (typeof body.access_token !== 'string' || typeof body.refresh_token !== 'string') throw new Error('Invalid session response.');
      const {data,error} = await db.auth.setSession({ access_token: body.access_token, refresh_token: body.refresh_token });
      if (error || data.user?.id !== UID || data.session?.user.id !== UID) { await db.auth.signOut({scope:'local'}); throw new Error('Session could not be verified.'); }
      window.location.assign('/workspace/');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Workspace could not be opened.'); setBusy(false); }
  }
  return <><button type="button" disabled={busy} onClick={enter} style={{background:'#193e32',color:'white',border:0,padding:'12px 18px',borderRadius:8}}>{busy?'Opening…':'Open RealVolt workspace'}</button><p role="status">{message}</p></>;
}
