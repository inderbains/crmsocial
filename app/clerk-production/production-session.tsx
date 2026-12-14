'use client';
import { SignIn, SignOutButton, useAuth } from '@clerk/nextjs';
import { useEffect, useState } from 'react';
type State = 'checking' | 'verified' | 'unavailable';
export default function ProductionSession() {
  const { isLoaded, isSignedIn, sessionId, getToken } = useAuth();
  const [state, setState] = useState<State>('checking');
  const [detail, setDetail] = useState('');
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setSlow(true), 10000);
    return () => clearTimeout(timer);
  }, [isLoaded]);
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !sessionId) return;
    const controller = new AbortController();
    let active = true;
    setState('checking');
    setDetail('');
    const timer = setTimeout(() => {
      controller.abort();
      if (active) { setDetail('Verification timed out'); setState('unavailable'); }
    }, 30000);
    Promise.resolve().then(async () => {
      const token = await getToken({ skipCache: true });
      if (!token) throw new Error('TOKEN_UNAVAILABLE');
      return fetch('/clerk-production/status/', { method: 'POST', cache: 'no-store', credentials: 'omit', redirect: 'error', headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
    })
      .then(async response => {
        const result = await response.json().catch(() => null);
        if (active) setDetail(response.ok ? '' : `HTTP ${response.status}: ${result?.code || 'INVALID_RESPONSE'}`);
        if (active) setState(response.ok && result?.verified === true && result?.code === 'SIGNED_PRODUCTION_TOKEN_VERIFIED' ? 'verified' : 'unavailable');
      })
      .catch(() => { if (active && !controller.signal.aborted) { setDetail('Token acquisition or network request failed'); setState('unavailable'); } })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [isLoaded, isSignedIn, sessionId, getToken]);
  return <div style={{width:'100%',display:'grid',justifyItems:'center',gap:16}}>
    {isLoaded && !isSignedIn ? <SignIn routing="hash" signUpUrl="/clerk-production/register/" forceRedirectUrl="/clerk-production/"/> :
      <div role="status" style={{width:'100%',padding:24,border:'1px solid #dce4d8',borderRadius:16,background:'white',display:'grid',gap:12}}>
        <h2>{!isLoaded ? (slow ? 'Clerk is taking longer than expected' : 'Loading Clerk session…') : state === 'verified' ? 'Production token verified' : state === 'unavailable' ? 'Server session verification unavailable' : 'Checking production session…'}</h2>
        <p>{state === 'verified' && isLoaded && isSignedIn ? 'The server verified a valid, unexpired production Clerk token. Live session revocation and existing account linking have not been checked.' : state === 'unavailable' ? 'The browser is signed in but the server could not verify the expected production session. Retry or sign out.' : 'Checking authentication only.'} No RealVolt workspace or database access has been granted.</p>
        {state === 'unavailable' && detail && <p>{detail}</p>}
        <button type="button" onClick={() => window.location.reload()}>Retry verification</button>
        {isLoaded && isSignedIn && <SignOutButton redirectUrl="/clerk-production/"><button type="button">Sign out</button></SignOutButton>}
      </div>}
    <a href="/?rv_legacy_login=1">Existing workspace login</a>
  </div>;
}
