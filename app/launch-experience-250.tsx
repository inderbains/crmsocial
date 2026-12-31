'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import s from './launch-experience-250.module.css';
import {profileComplete,deferredThisLogin,deferThisLogin} from '../lib/rv253-profile-prompt';

import RealVoltFooter from '../components/rv-brand/RealVoltFooter';
import {initialProgress,setupComplete,shouldShowGettingStarted,type Progress} from '../lib/rv252-onboarding';
type Ticket={id:string;category:string;subject:string;message:string;status:string;response:string;created_at:string};

const categories=['Question','Bug','Feature request','Billing'];
export default function LaunchExperience({userId,independentAgent,isBrokerageAdmin,profileSettled,sessionId,deferredThisMount,onDeferSetup,onProfile,onCrm,onTransactions,onBackOffice,notify,autoPrompt=true,refreshKey=''}:{
 userId:string;autoPrompt?:boolean;refreshKey?:string;independentAgent:boolean;isBrokerageAdmin:boolean;profileSettled:boolean;sessionId:string;deferredThisMount:boolean;onDeferSetup:()=>void;onProfile:()=>void;onCrm:()=>void;onTransactions:()=>void;onBackOffice:()=>void;notify:(message:string)=>void;
}){
 const db=getSupabase();
 const [progress,setProgress]=useState(initialProgress),[loaded,setLoaded]=useState(false),[guideError,setGuideError]=useState('');
 const [manualOpen,setManualOpen]=useState(false);
 const [deferral,setDeferral]=useState({sessionId:'',checked:false,deferred:false});
 useEffect(()=>{let skipped=false;try{skipped=deferredThisLogin(sessionStorage,userId,sessionId,'setup')}catch{};setDeferral({sessionId,checked:true,deferred:skipped})},[userId,sessionId]);
 const setupDialog=useRef<HTMLDialogElement>(null),supportDialog=useRef<HTMLDialogElement>(null);
 const writePending=useRef(false),readVersion=useRef(0),completionAttempted=useRef(false);
 const [profile,setProfile]=useState(false),[contact,setContact]=useState(false),[transaction,setTransaction]=useState(false);
 const [supportOpen,setSupportOpen]=useState(false),[tickets,setTickets]=useState<Ticket[]>([]),[supportError,setSupportError]=useState('');
 const [category,setCategory]=useState('Question'),[subject,setSubject]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false);
 useEffect(()=>{
  if(!db)return;let live=true;
  async function read(){
   if(writePending.current)return;const version=++readVersion.current;
   const [p,a,c,d]=await Promise.all([
    db!.from('rv250_onboarding').select('reviewed_branding,reviewed_invites,dismissed,remind_after,completed_at').eq('user_id',userId).maybeSingle(),
    db!.from('agent_workspace_profiles').select('full_name,public_email,public_phone').eq('user_id',userId).maybeSingle(),
    db!.from('crm_contacts').select('id',{count:'exact',head:true}).eq('user_id',userId),
    independentAgent?Promise.resolve({count:0,error:null}):db!.from('deal_files').select('id',{count:'exact',head:true}).eq('user_id',userId).is('rv_deleted_at',null)
   ]);
   if(!live||version!==readVersion.current)return;
   if(p.error||a.error||c.error||d.error){setGuideError('Getting started checklist is temporarily unavailable.');return}
   setProgress(p.data||initialProgress);setProfile(profileComplete(a.data));setContact((c.count||0)>0);setTransaction((d.count||0)>0);setGuideError('');setLoaded(true);
  }
  void read();window.addEventListener('focus',read);window.addEventListener('realvolt:agent-marketing-profile-updated',read);
  return()=>{live=false;window.removeEventListener('focus',read);window.removeEventListener('realvolt:agent-marketing-profile-updated',read)};
 },[db,userId,independentAgent,refreshKey,manualOpen]);
 const saveProgress=useCallback(async(change:Partial<Progress>)=>{
  if(!db||writePending.current)return false;
  writePending.current=true;readVersion.current++;setSaving(true);
  try{
   // Only update the changed fields; do not overwrite another device's
   // review flags or persisted completion with a stale local snapshot.
   const r=await db.from('rv250_onboarding').upsert({user_id:userId,...change},{onConflict:'user_id',defaultToNull:false});
   if(r.error)throw r.error;
   setProgress(previous=>({...previous,...change}));return true;
  }catch{notify('Could not save setup progress. Please try again.');return false}
  finally{writePending.current=false;setSaving(false)}
 },[db,userId,notify]);
 const loadTickets=useCallback(async()=>{
  if(!db)return;
  const r=await db.from('rv250_support_tickets').select('id,category,subject,message,status,response,created_at').eq('user_id',userId).order('created_at',{ascending:false}).limit(100);
  if(r.error){setSupportError('Support tickets could not be loaded. You can still email info@realvolt.ca.');return}
  setTickets(r.data||[]);setSupportError('');
 },[db,userId]);
 useEffect(()=>{if(supportOpen){void loadTickets();window.addEventListener('focus',loadTickets);return()=>window.removeEventListener('focus',loadTickets)}},[supportOpen,loadTickets]);
 async function submit(e:FormEvent){
  e.preventDefault();if(!db||busy)return;if(subject.trim().length<5||message.trim().length<10){setSupportError('Enter a subject of at least 5 characters and a description of at least 10.');return}
  setBusy(true);
  const r=await db.from('rv250_support_tickets').insert({user_id:userId,category,subject:subject.trim(),message:message.trim()}).select('id').single();
  if(r.error){setSupportError('Your ticket could not be submitted. Please retry or email info@realvolt.ca.');}
  else{setSubject('');setMessage('');notify('Support ticket submitted. Check here for the response.');await loadTickets()}
  setBusy(false);
 }
 const steps=[
  {id:'profile',title:'Complete your profile',detail:'Add your name and contact details.',done:profile,open:onProfile},
  {id:'brand',title:'Review your branding',detail:isBrokerageAdmin?'Review brokerage and agent branding.':'Review your headshot and personal branding.',done:progress.reviewed_branding,open:isBrokerageAdmin?onBackOffice:onProfile,review:()=>void saveProgress({reviewed_branding:true})},
  ...(isBrokerageAdmin?[{id:'invite',title:'Invite your agents',detail:'Open Back Office → Agent Management and review invitations.',done:progress.reviewed_invites,open:onBackOffice,review:()=>void saveProgress({reviewed_invites:true})}]:[]),
  {id:'contact',title:'Add your first CRM contact',detail:'Create a contact in your private CRM.',done:contact,open:onCrm},
  ...(!independentAgent?[{id:'transaction',title:'Create your first transaction',detail:'Use the existing Transactions workflow.',done:transaction,open:onTransactions}]:[])
 ];
 const done=steps.filter(x=>x.done).length;
 const complete=loaded&&setupComplete(progress,steps);
 const popupOpen=shouldShowGettingStarted({loaded:loaded&&deferral.checked&&deferral.sessionId===sessionId,complete,manual:manualOpen,profileSettled,deferred:!autoPrompt||deferredThisMount||deferral.deferred});
 useEffect(()=>{
  if(!complete||progress.completed_at||saving||completionAttempted.current)return;
  completionAttempted.current=true;
  void saveProgress({completed_at:new Date().toISOString()});
 },[complete,progress.completed_at,saving,saveProgress]);
 useEffect(()=>{
  const el=setupDialog.current;if(!el)return;
  if(popupOpen&&!el.open)el.showModal();
  else if(!popupOpen&&el.open)el.close();
  return()=>{if(el.open)el.close()};
 },[popupOpen]);
 useEffect(()=>{
  const el=supportDialog.current;if(!el)return;
  if(supportOpen&&!el.open)el.showModal();
  else if(!supportOpen&&el.open)el.close();
  return()=>{if(el.open)el.close()};
 },[supportOpen]);
 function remindLater(){
  if(writePending.current)return;
  setManualOpen(false);onDeferSetup();setDeferral({sessionId,checked:true,deferred:true});
  try{deferThisLogin(sessionStorage,userId,sessionId,'setup')}catch{}
 }
 return <>
  <dialog ref={setupDialog} className={s.dialog} aria-labelledby="rv-setup-title" aria-describedby="rv-setup-description" onCancel={e=>{e.preventDefault();remindLater()}}>
   <div className={s.head}><div><h2 id="rv-setup-title">Getting started</h2><p id="rv-setup-description">Complete these steps to set up your workspace. {done} of {steps.length} completed.</p></div></div>
   <div className={s.progress} role="progressbar" aria-label="Getting started progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}><span style={{width:(done/steps.length*100)+'%'}}/></div><div className={s.steps}>
    {steps.map(step=><div key={step.id} className={s.step}><span className={s.check} aria-label={step.done?'Completed':'Not completed'}>{step.done?'✓':'○'}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div><button type="button" className="btn smallbtn" disabled={saving} onClick={()=>{remindLater();step.open()}}>{step.done?'Open':'Start'}</button>{!step.done&&step.review&&<button type="button" className="btn smallbtn" onClick={step.review} disabled={saving}>Mark reviewed</button>}</div>)}
   </div>
   <div className={s.dialogActions}><button type="button" className={s.remindButton} disabled={saving} onClick={remindLater}>Remind me later</button></div>
  </dialog>
  <dialog ref={supportDialog} className={s.dialog} aria-labelledby="rv-help-desk-title" onCancel={e=>{e.preventDefault();setSupportOpen(false)}}>
   <div className={s.head}><div><h2 id="rv-help-desk-title">Help Desk</h2><p>Guides, answers and support tickets.</p></div><div className={s.actions}><a className="btn smallbtn" href="/help/" target="_blank" rel="noreferrer">Help guides ↗</a><button type="button" className="btn smallbtn" onClick={()=>setSupportOpen(false)}>Close</button></div></div>
   {supportOpen&&<><form className={s.form} onSubmit={submit}><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Subject<input required maxLength={120} minLength={5} value={subject} onChange={e=>setSubject(e.target.value)}/></label><label>What can we help with?<textarea required minLength={10} maxLength={3000} value={message} onChange={e=>setMessage(e.target.value)}/></label><p className={s.muted}>Only you and verified RealVolt platform support can see this ticket. Do not include client documents, payment details or passwords.</p><button className="btn primary" disabled={busy}>{busy?'Submitting…':'Submit ticket'}</button></form>
    {supportError&&<p className={s.error} role="alert">{supportError}</p>}
    <div className={s.tickets}><div className={s.head}><h2>My tickets</h2><button className="btn smallbtn" type="button" onClick={()=>void loadTickets()}>Refresh</button></div>
    {!tickets.length&&<p className={s.muted}>No tickets yet.</p>}
    {tickets.map(t=><article className={s.ticket} key={t.id}><h3>{t.subject}</h3><p className={s.muted}>{t.category} · {t.status} · {new Date(t.created_at).toLocaleDateString('en-CA')}</p><p>{t.message}</p>{t.response&&<p><strong>RealVolt support:</strong> {t.response}</p>}</article>)}</div>
   </>}
  </dialog>
  <RealVoltFooter variant="workspace" workspaceActions={<>
   {loaded&&!complete&&<button type="button" onClick={()=>setManualOpen(true)}>Getting Started</button>}
   <button type="button" onClick={()=>setSupportOpen(true)}>Help Desk</button>
   {guideError&&<span className={s.muted} role="status">{guideError}</span>}
  </>}/>
 </>;
}
