'use client';
import { SignIn, SignOutButton, useAuth } from '@clerk/nextjs';
import { useEffect, useState } from 'react';
type State = 'checking' | 'verified' | 'unavailable';
export default function ProductionSession() {
  const { isLoaded, isSignedIn, sessionId } = useAuth();
  const [state, setState] = useState<State>('checking');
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
    const timer = setTimeout(() => {
      controller.abort();
      if (active) setState('unavailable');
    }, 10000);
    fetch('/clerk-production/status/', { cache: 'no-store', credentials: 'same-origin', signal: controller.signal })
      .then(async response => {
        const result = response.ok ? await response.json() : null;
        if (active) setState(result?.verified === true ? 'verified' : 'unavailable');
      })
      .catch(() => { if (active) setState('unavailable'); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [isLoaded, isSignedIn, sessionId]);
  return <div style={{width:'100%',display:'grid',justifyItems:'center',gap:16}}>
    {isLoaded && !isSignedIn ? <SignIn routing="hash" signUpUrl="/clerk-production/register/" forceRedirectUrl="/clerk-production/"/> :
      <div role="status" style={{width:'100%',padding:24,border:'1px solid #dce4d8',borderRadius:16,background:'white',display:'grid',gap:12}}>
        <h2>{!isLoaded ? (slow ? 'Clerk is taking longer than expected' : 'Loading Clerk session…') : state === 'verified' ? 'Production identity verified' : state === 'unavailable' ? 'Server session verification unavailable' : 'Checking production session…'}</h2>
        <p>{state === 'verified' && isLoaded && isSignedIn ? 'Clerk authenticated this session using the production instance.' : state === 'unavailable' ? 'The browser is signed in but the server could not verify the expected production session. Retry or sign out.' : 'Checking authentication only.'} No RealVolt workspace or database access has been granted.</p>
        <button type="button" onClick={() => window.location.reload()}>Retry verification</button>
        {isLoaded && isSignedIn && <SignOutButton redirectUrl="/clerk-production/"><button type="button">Sign out</button></SignOutButton>}
      </div>}
    <a href="/?rv_legacy_login=1">Existing workspace login</a>
  </div>;
}
