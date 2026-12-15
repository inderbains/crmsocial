'use client';
import { SignIn, SignOutButton, useAuth } from '@clerk/nextjs';
import { useEffect, useRef, useState } from 'react';
import { getSupabase } from '../../lib/supabase';
const TEST_UID='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const MARKER='rv185-original-test-session';
type State = 'checking' | 'verified' | 'unavailable';
export default function ProductionSession() {
  const { isLoaded, isSignedIn, sessionId, getToken } = useAuth();
  const [state, setState] = useState<State>('checking');
  const [detail, setDetail] = useState('');
  const [slow, setSlow] = useState(false);
  const [opening,setOpening]=useState(false);
  const [bridgeError,setBridgeError]=useState('');
  const openingRef=useRef(false);
  async function openOriginal(){
    if(openingRef.current||!isSignedIn||!sessionId||state!=='verified')return;
    openingRef.current=true;setOpening(true);setBridgeError('');
    let db: ReturnType<typeof getSupabase>=null;
    let attemptedInstall=false;
    try{
      db=getSupabase();if(!db)throw new Error('SUPABASE_BROWSER_CONFIGURATION_MISSING');
      const storageKey='sb-ilrylxpsbjxeluiuleyk-auth-token';
      const stored=localStorage.getItem(storageKey);
      const current=await db.auth.getSession();
      if(stored||current.data.session||localStorage.getItem(storageKey))throw new Error('EXISTING_REALVOLT_SESSION — Sign out of the original workspace or open a fresh Incognito window.');
      if(current.error&&current.error.name!=='AuthSessionMissingError'&&current.error.code!=='session_not_found')throw new Error('EXISTING_SESSION_CHECK_FAILED');
      const token=await getToken({skipCache:true});if(!token)throw new Error('TOKEN_UNAVAILABLE');
      const response=await fetch('/api/rv-clerk-original-workspace/',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(65000),headers:{Authorization:`Bearer ${token}`,'X-RV-Bridge':'185-test'}});
      const body=await response.json().catch(()=>null);
      if(!response.ok||body?.code!=='ORIGINAL_WORKSPACE_READY')throw new Error(`HTTP ${response.status}: ${typeof body?.code==='string'?body.code:'INVALID_RESPONSE'}`);
      if(typeof body.access_token!=='string'||typeof body.refresh_token!=='string')throw new Error('SESSION_RESPONSE_INVALID');
      // Do not overwrite an account signed in concurrently in another tab.
      if(localStorage.getItem(storageKey)||(await db.auth.getSession()).data.session)throw new Error('ANOTHER_REALVOLT_SESSION_APPEARED');
      localStorage.setItem(MARKER,sessionId);
      attemptedInstall=true;
      const {data,error}=await db.auth.setSession({access_token:body.access_token,refresh_token:body.refresh_token});
      if(error||data.user?.id!==TEST_UID||data.session?.user.id!==TEST_UID)throw new Error('SESSION_USER_MISMATCH');
      const verified=await db.auth.getUser();
      if(verified.error||verified.data.user?.id!==TEST_UID)throw new Error('SUPABASE_USER_VERIFICATION_FAILED');
      window.location.assign('/workspace/');
    }catch(e){
      if(attemptedInstall){try{await db?.auth.signOut({scope:'local'});}catch{}try{localStorage.removeItem(MARKER);}catch{}}
      setBridgeError(e instanceof Error?e.message:'ORIGINAL_WORKSPACE_UNAVAILABLE');
      setOpening(false);openingRef.current=false;
    }
  }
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
        {state==='verified'&&isLoaded&&isSignedIn&&<>
          <button type="button" disabled={opening} onClick={()=>void openOriginal()} style={{background:'#193e32',color:'#fff',border:0,borderRadius:8,padding:12}}>{opening?'Opening original workspace…':'Open original RealVolt workspace'}</button>
          <p style={{fontSize:13}}>Approved test account only. Sign out and sign in again if your Clerk session is not fresh. This opens the original modules, not the separate pilot.</p>
          {bridgeError&&<p role="alert" style={{color:'#9b2c1b'}}>{bridgeError}</p>}
        </>}
        <button type="button" onClick={() => window.location.reload()}>Retry verification</button>
        {isLoaded && isSignedIn && <SignOutButton redirectUrl="/clerk-production/"><button type="button">Sign out</button></SignOutButton>}
      </div>}
    <a href="/?rv_legacy_login=1">Existing workspace login</a>
  </div>;
}
