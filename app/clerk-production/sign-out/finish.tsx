'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth, useClerk } from '@clerk/nextjs';
import { clerkLogoutAction, OIDC_LOGOUT_PENDING } from '../../../lib/rv-clerk-oidc-logout';
export default function FinishClerkLogout() {
  const clerk = useClerk();
  const {isLoaded, userId, sessionId} = useAuth();
  const attempted = useRef(false);
  const running = useRef(false);
  const [busy,setBusy] = useState(false);
  const [needsAction,setNeedsAction] = useState(false);
  const [message,setMessage] = useState('Finishing secure sign-out…');
  const finish = useCallback(async () => {
    if (!isLoaded || running.current) return;
    const action = clerkLogoutAction(userId,sessionId);
    if (action === 'mismatch') {
      setMessage('A different Clerk account is active. Its session has not been changed.');
      setNeedsAction(true);
      return;
    }
    running.current = true;
    setBusy(true);
    setNeedsAction(false);
    try {
      if (action === 'end-session' && sessionId) {
        // End the approved browser session only; do not revoke other devices.
        await clerk.signOut({sessionId,redirectUrl:'/'});
      }
      try {
        sessionStorage.removeItem(OIDC_LOGOUT_PENDING);
        sessionStorage.removeItem('rv-clerk-workspace-pending-v2');
      } catch { /* Navigation hints only. */ }
      window.location.replace('/');
    } catch {
      setMessage('Clerk sign-out could not be completed. Please retry.');
      setNeedsAction(true);
    } finally { running.current = false; setBusy(false); }
  },[clerk,isLoaded,userId,sessionId]);
  useEffect(() => {
    if (!isLoaded || attempted.current) return;
    attempted.current = true;
    try {
      if (sessionStorage.getItem(OIDC_LOGOUT_PENDING) === '1') { void finish(); return; }
    } catch { /* Explicit sign-out button is available. */ }
    setMessage('Complete sign-out from RealVolt.');
    setNeedsAction(true);
  },[isLoaded,finish]);
  if (!needsAction) return <p role="status" aria-live="polite" style={{margin:0,color:'#193e32'}}>Signing out securely…</p>;
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2>Sign out of RealVolt</h2>
    <p role="status">{message}</p>
    <button type="button" disabled={!isLoaded || busy} onClick={()=>void finish()}>{busy?'Signing out…':'Complete sign-out'}</button>
  </section>;
}
