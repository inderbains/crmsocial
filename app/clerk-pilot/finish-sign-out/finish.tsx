'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth, useClerk } from '@clerk/nextjs';
import { PILOT_LOGOUT_KEY } from '../../../lib/rv-clerk-main-login-pilot';

export default function FinishSignOut({expectedSessionId}:{expectedSessionId:string}) {
  const clerk = useClerk();
  const {isLoaded,sessionId} = useAuth();
  const attempted = useRef(false);
  const running = useRef(false);
  const [message,setMessage] = useState('Complete sign-out from the test account.');
  const finish = useCallback(async()=>{
    if (running.current || !isLoaded) return;
    if (sessionId !== expectedSessionId) {setMessage('The active session changed. Sign out of the correct account from the Clerk pilot.');return;}
    running.current = true;
    setMessage('Signing out…');
    try {
      try {sessionStorage.removeItem(PILOT_LOGOUT_KEY);} catch {/* UI marker only */}
      await clerk.signOut({sessionId:expectedSessionId,redirectUrl:'/'});
    } catch {
      setMessage('Clerk sign-out did not complete. Try the button again.');
    } finally {running.current = false;}
  },[clerk,expectedSessionId,isLoaded,sessionId]);
  useEffect(()=>{
    if (!isLoaded || attempted.current) return;
    attempted.current=true;
    // Automatic sign-out only after the user explicitly clicked Sign out in the dashboard.
    try {if(sessionStorage.getItem(PILOT_LOGOUT_KEY)==='1') void finish();} catch {/* explicit button remains */}
  },[isLoaded,finish]);
  return <><p role="status">{message}</p><button type="button" onClick={()=>void finish()} disabled={!isLoaded}>Complete sign-out</button></>;
}
