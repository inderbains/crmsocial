'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import {emptyDetails,profileComplete,profilePromptVisible,loginSessionId,deferredThisLogin,deferThisLogin,type ProfileDetails} from '../lib/rv253-profile-prompt';
import s from './launch-experience-250.module.css';

export type ProfilePromptStatus={userId:string;settled:boolean;sessionId:string};
export default function ProfileCompletion({userId,displayName,notify,onPromptStatus}:{userId:string;displayName:string;notify:(message:string)=>void;onPromptStatus:(status:ProfilePromptStatus)=>void}){
 const db=getSupabase();
 const [details,setDetails]=useState<ProfileDetails>(emptyDetails),[loaded,setLoaded]=useState(false),[complete,setComplete]=useState(false),[deferred,setDeferred]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const [checked,setChecked]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),sessionId=useRef(''),savingRef=useRef(false);
 useEffect(()=>{
  if(!db){setChecked(true);return;}
  let live=true;let version=0;
  async function read(){
   if(savingRef.current)return;const current=++version;
   const [profile,session]=await Promise.all([
    db!.from('agent_workspace_profiles').select('full_name,public_email,public_phone').eq('user_id',userId).maybeSingle(),
    db!.auth.getSession()
   ]);
   if(!live||current!==version)return;
   if(session.error||session.data.session?.user.id!==userId){setChecked(true);return;}
   const id=loginSessionId(session.data.session.access_token);sessionId.current=id;
   if(profile.error){setChecked(true);return;}
   const saved=profile.data;
   const values={full_name:saved?.full_name||displayName||'',public_email:saved?.public_email||'',public_phone:saved?.public_phone||''};
   setDetails(values);setComplete(profileComplete(saved));
   try{setDeferred(previous=>previous||deferredThisLogin(sessionStorage,userId,id))}catch{/* in-memory deferral remains available */}
   setLoaded(true);setChecked(true);
  }
  const changed=()=>void read().catch(()=>{if(live)setChecked(true)});
  changed();
  window.addEventListener('realvolt:agent-marketing-profile-updated',changed);
  return()=>{live=false;window.removeEventListener('realvolt:agent-marketing-profile-updated',changed)};
 },[db,userId,displayName]);
 const open=profilePromptVisible(loaded,complete,deferred);
 useEffect(()=>{
  const el=dialog.current;if(!el)return;
  if(open&&!el.open)el.showModal();
  else if(!open&&el.open)el.close();
  return()=>{if(el.open)el.close()};
 },[open]);
 useEffect(()=>{onPromptStatus({userId,settled:checked&&!open,sessionId:sessionId.current})},[userId,checked,open,onPromptStatus,loaded]);
 function remindLater(){
  if(savingRef.current)return;
  setDeferred(true);
  try{deferThisLogin(sessionStorage,userId,sessionId.current)}catch{/* in-memory deferral remains available */}
 }
 const patch=(key:keyof ProfileDetails,value:string)=>setDetails(previous=>({...previous,[key]:value}));
 async function save(event:FormEvent){
  event.preventDefault();if(!db||savingRef.current)return;
  const values={full_name:details.full_name.trim(),public_email:details.public_email.trim(),public_phone:details.public_phone.trim()};
  if(!profileComplete(values)){setError('Enter your name and at least one contact method.');return}
  if(values.public_email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.public_email)){setError('Enter a valid contact email.');return}
  savingRef.current=true;setSaving(true);setError('');
  try{
   // Existing profile RLS enforces owner access. This partial upsert does not
   // replace biography, headshot, logo, title, licence or existing website.
   const result=await db.from('agent_workspace_profiles').upsert({user_id:userId,...values},{onConflict:'user_id',defaultToNull:false});
   if(result.error)throw result.error;
   setDetails(values);setComplete(true);
   window.dispatchEvent(new Event('realvolt:agent-marketing-profile-updated'));
   notify('Your profile has been saved.');
  }catch{setError('Your profile could not be saved. Please try again.')}
  finally{savingRef.current=false;setSaving(false)}
 }
 return <dialog ref={dialog} className={s.dialog+' '+s.profileDialog} aria-labelledby="rv-profile-welcome" aria-describedby="rv-profile-description" onCancel={event=>{event.preventDefault();remindLater()}}>
  <div className={s.head}><div><p className={s.profileEyebrow}>Welcome to RealVolt</p><h2 id="rv-profile-welcome">Complete your profile</h2><p id="rv-profile-description">Add your name and at least one contact detail. These are your public agent contact details for marketing.</p></div></div>
  <form className={s.form} onSubmit={save}>
   <label>Public agent name<input required autoComplete="name" maxLength={150} value={details.full_name} onChange={event=>patch('full_name',event.target.value)} placeholder="Full name"/></label>
   <label>Contact email<input type="email" autoComplete="email" maxLength={240} value={details.public_email} onChange={event=>patch('public_email',event.target.value)} placeholder="you@example.com"/></label>
   <label>Phone number<input type="tel" autoComplete="tel" maxLength={40} value={details.public_phone} onChange={event=>patch('public_phone',event.target.value)} placeholder="604-555-0123"/></label>
   {error&&<p className={s.error} role="alert">{error}</p>}
   <div className={s.profileActions}>
    <button type="button" className={s.remindButton} disabled={saving} onClick={remindLater}>Remind me later</button>
    <button type="submit" className={s.saveProfileButton} disabled={saving}>{saving?'Saving…':'Save profile'}</button>
   </div>
  </form>
 </dialog>;
}
