'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {ADMIN_RECOVERY_ORIGIN,ADMIN_RECOVERY_PATH,readRecoveryFragment,recoveryPasswordError} from '../../../lib/rv-admin-recovery-201';
import styles from '../platform.module.css';

type Phase='checking'|'request'|'reset'|'sent'|'done'|'unavailable';

export default function RecoveryForm(){
 const initialized=useRef(false),client=useRef<SupabaseClient|null>(null),ownerId=useRef<string|null>(null),running=useRef(false);
 const [phase,setPhase]=useState<Phase>('checking'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[confirmation,setConfirmation]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');

 async function verifyOwner(sb:SupabaseClient){
  const user=await sb.auth.getUser();
  if(user.error||!user.data.user?.email_confirmed_at)throw Error('Recovery session is invalid.');
  const permission=await sb.rpc('rv_platform_admin_allowed');
  if(permission.error||permission.data!==true)throw Error('Recovery session is invalid.');
  return user.data.user.id;
 }
 async function discard(sb:SupabaseClient){
  try{await sb.auth.signOut({scope:'local'});}catch{/* In-memory session is discarded; never persisted. */}
  finally{await sb.auth.stopAutoRefresh();client.current=null;ownerId.current=null;}
 }
 useEffect(()=>{
  if(initialized.current)return;
  initialized.current=true;
  // Read recovery credentials only from the URL fragment, then remove them before
  // any network requests or interaction. Never use the regular workspace session.
  const callback=readRecoveryFragment(window.location.hash);
  const hasQuery=window.location.search.length>0;
  if(window.location.hash||hasQuery)window.history.replaceState(window.history.state,'',ADMIN_RECOVERY_PATH);
  if(window.location.origin!==ADMIN_RECOVERY_ORIGIN){setPhase('unavailable');return;}
  if(callback.kind==='empty'&&!hasQuery){setPhase('request');return;}
  if(callback.kind!=='recovery'||hasQuery){setError('The recovery link is invalid or has expired. Request a new link.');setPhase('request');return;}
  async function recover(access_token:string,refresh_token:string){
   let sb:SupabaseClient|null=null;
   try{
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if(!url||!key)throw Error('Recovery unavailable');
    sb=createClient(url,key,{auth:{storageKey:'rv-platform-recovery-201',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,flowType:'implicit'}});
    const session=await sb.auth.setSession({access_token,refresh_token});
    if(session.error||!session.data.session)throw Error('Recovery session is invalid.');
    const id=await verifyOwner(sb);
    if(id!==session.data.user?.id)throw Error('Recovery session is invalid.');
    ownerId.current=id;client.current=sb;setPhase('reset');
   }catch{if(sb)await discard(sb);setError('The recovery link is invalid, expired, or does not belong to the platform owner. Request a new link.');setPhase('request');}
  }
  void recover(callback.access_token,callback.refresh_token);
 },[]);

 async function requestLink(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(running.current)return;running.current=true;setBusy(true);setError('');
  try{
   const r=await fetch('/api/rv-admin/password-reset/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email})});
   if(!r.ok)throw Error('Unable to send a recovery email. Check the address or try again in a few minutes.');
   setPhase('sent');
  }catch(e){setError(e instanceof Error?e.message:'Unable to request a recovery link.');}
  finally{running.current=false;setBusy(false);}
 }
 async function reset(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const sb=client.current,id=ownerId.current;
  if(!sb||!id||running.current)return;
  const invalid=recoveryPasswordError(password,confirmation);
  if(invalid){setError(invalid);return;}
  running.current=true;setBusy(true);setError('');
  try{
   if(await verifyOwner(sb)!==id)throw Error('Recovery session is invalid.');
   const result=await sb.auth.updateUser({password});
   if(result.error||result.data.user?.id!==id){setError('Password could not be updated. Try a different strong password, or request a fresh recovery link.');return;}
   setPassword('');setConfirmation('');await discard(sb);setPhase('done');
  }catch{await discard(sb);setPassword('');setConfirmation('');setError('Your recovery session ended. Request a new recovery link.');setPhase('request');}
  finally{running.current=false;setBusy(false);}
 }
 return <div className={styles.shell}><div className={styles.top}><div className={styles.brand}><span>ϟ</span>realvolt.<small> PLATFORM ADMIN</small></div></div>
 {phase==='checking'&&<section className={styles.auth} role="status"><h1>Checking recovery link…</h1></section>}
 {phase==='unavailable'&&<section className={styles.auth}><h1>Password recovery</h1><p>For your security, use the official RealVolt website.</p><a href={ADMIN_RECOVERY_ORIGIN+ADMIN_RECOVERY_PATH}>Open RealVolt password recovery</a></section>}
 {phase==='request'&&<form className={styles.auth} onSubmit={requestLink}><h1>Forgot your password?</h1><p>Enter your registered platform owner email. We will send you a secure password recovery link if the address matches.</p>
 {error&&<p className={styles.error} role="alert">{error}</p>}
 <label>Email<input autoComplete="username" type="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254}/></label>
 <button disabled={busy}>{busy?'Sending…':'Send reset link'}</button><a href="/admin/">Back to Super Admin sign in</a></form>}
 {phase==='sent'&&<section className={styles.auth}><h1>Check your email</h1><p role="status">If the address is registered for platform administration, you will receive a password reset link. Check your spam folder as well.</p><button type="button" onClick={()=>{setPhase('request');setError('');}}>Use another address or resend</button><a href="/admin/">Back to sign in</a></section>}
 {phase==='reset'&&<form className={styles.auth} onSubmit={reset}><h1>Choose a new password</h1><p>Use at least 12 characters. This changes the password for your existing platform owner account only.</p>
 {error&&<p className={styles.error} role="alert">{error}</p>}
 <label>New password<input type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <label>Confirm password<input type="password" autoComplete="new-password" required minLength={12} maxLength={72} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>
 <button disabled={busy}>{busy?'Updating…':'Update password'}</button><a href="/admin/">Cancel and return to sign in</a></form>}
 {phase==='done'&&<section className={styles.auth}><h1>Password updated</h1><p role="status">Sign in with your new password. You will still be asked for your usual six-digit email verification code.</p><a href="/admin/">Sign in to Super Admin</a></section>}
 </div>;
}
