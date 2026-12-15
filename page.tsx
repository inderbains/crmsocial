'use client';
import {useAuth,useClerk} from '@clerk/nextjs';
import {useCallback,useEffect,useRef,useState} from 'react';
const MARKER='rv185-original-test-session';
const PENDING='rv185-original-test-logout';
const SUBJECT='user_3NTpWvtWrlJOshHY0DpPqsSGal7';
export default function OriginalWorkspaceSignOut(){
 const {isLoaded,isSignedIn,userId,sessionId}=useAuth();const clerk=useClerk();
 const [message,setMessage]=useState('Completing sign-out from the original workspace.');const started=useRef(false),busy=useRef(false);
 const finish=useCallback(async()=>{
  if(!isLoaded||busy.current)return;
  try{
   const expected=localStorage.getItem(MARKER);
   if(!isSignedIn){localStorage.removeItem(MARKER);sessionStorage.removeItem(PENDING);window.location.replace('/');return;}
   if(userId!==SUBJECT||!sessionId||sessionId!==expected){setMessage('The active Clerk session has changed. Sign out from the correct account separately.');return;}
   busy.current=true;setMessage('Signing out of Clerk…');
   await clerk.signOut({sessionId,redirectUrl:'/'});
   localStorage.removeItem(MARKER);sessionStorage.removeItem(PENDING);
  }catch{setMessage('Clerk sign-out did not finish. Use the button again.');}finally{busy.current=false;}
 },[isLoaded,isSignedIn,userId,sessionId,clerk]);
 useEffect(()=>{if(!isLoaded||started.current)return;started.current=true;try{if(sessionStorage.getItem(PENDING)==='1')void finish();}catch{}},[isLoaded,finish]);
 return <section style={{width:'100%',padding:24,background:'white',border:'1px solid #dce4d8',borderRadius:16}}><h2>Sign out of RealVolt</h2><p role="status">{message}</p><button type="button" onClick={()=>void finish()} disabled={!isLoaded}>Complete sign-out</button><p><a href="/">Return to homepage</a></p></section>;
}
