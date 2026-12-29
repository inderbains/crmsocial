'use client';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import s from './launch-experience-250.module.css';

type Progress={reviewed_branding:boolean;reviewed_invites:boolean;dismissed:boolean};
type Ticket={id:string;category:string;subject:string;message:string;status:string;response:string;created_at:string};
const initial:Progress={reviewed_branding:false,reviewed_invites:false,dismissed:false};
const categories=['Question','Bug','Feature request','Billing'];
export default function LaunchExperience({userId,independentAgent,isBrokerageAdmin,onProfile,onCrm,onTransactions,onBackOffice,notify}:{
 userId:string;independentAgent:boolean;isBrokerageAdmin:boolean;onProfile:()=>void;onCrm:()=>void;onTransactions:()=>void;onBackOffice:()=>void;notify:(message:string)=>void;
}){
 const db=getSupabase();
 const [progress,setProgress]=useState(initial),[loaded,setLoaded]=useState(false),[guideError,setGuideError]=useState('');
 const [profile,setProfile]=useState(false),[contact,setContact]=useState(false),[transaction,setTransaction]=useState(false);
 const [supportOpen,setSupportOpen]=useState(false),[tickets,setTickets]=useState<Ticket[]>([]),[supportError,setSupportError]=useState('');
 const [category,setCategory]=useState('Question'),[subject,setSubject]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[saving,setSaving]=useState(false);
 useEffect(()=>{
  if(!db)return;let live=true;
  async function read(){
   const [p,a,c,d]=await Promise.all([
    db!.from('rv250_onboarding').select('reviewed_branding,reviewed_invites,dismissed').eq('user_id',userId).maybeSingle(),
    db!.from('agent_workspace_profiles').select('full_name,public_email,public_phone').eq('user_id',userId).maybeSingle(),
    db!.from('crm_contacts').select('id',{count:'exact',head:true}).eq('user_id',userId),
    independentAgent?Promise.resolve({count:0,error:null}):db!.from('deal_files').select('id',{count:'exact',head:true}).eq('user_id',userId).is('rv_deleted_at',null)
   ]);
   if(!live)return;
   if(p.error||a.error||c.error||d.error){setGuideError('Getting started checklist is temporarily unavailable.');return}
   setProgress(p.data||initial);setProfile(Boolean(a.data?.full_name?.trim()&&(a.data?.public_email?.trim()||a.data?.public_phone?.trim())));setContact((c.count||0)>0);setTransaction((d.count||0)>0);setGuideError('');setLoaded(true);
  }
  void read();window.addEventListener('focus',read);
  return()=>{live=false;window.removeEventListener('focus',read)};
 },[db,userId,independentAgent]);
 async function saveProgress(change:Partial<Progress>){
  if(!db||saving)return;setSaving(true);const next={...progress,...change};
  const r=await db.from('rv250_onboarding').upsert({user_id:userId,...next},{onConflict:'user_id'});
  if(r.error){notify('Could not save checklist progress.');}else setProgress(next);setSaving(false);
 }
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
 return <div className={s.wrap}>
  {guideError?<section className="panel"><p className={s.muted}>{guideError}</p></section>:loaded&&<section className="panel">
   <div className={s.head}><div><h2>{done===steps.length?'You’re ready to get started':'Getting started'}</h2><p>{done} of {steps.length} steps completed</p></div><button type="button" className="btn smallbtn" disabled={saving} onClick={()=>void saveProgress({dismissed:!progress.dismissed})}>{progress.dismissed?'Show checklist':'Hide checklist'}</button></div>
   {!progress.dismissed&&<><div className={s.progress} role="progressbar" aria-label="Getting started progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={done}><span style={{width:(done/steps.length*100)+'%'}}/></div><div className={s.steps}>
    {steps.map(step=><div key={step.id} className={s.step}><span className={s.check} aria-label={step.done?'Completed':'Not completed'}>{step.done?'✓':'○'}</span><div><strong>{step.title}</strong><p>{step.detail}</p></div><button type="button" className="btn smallbtn" onClick={step.open}>{step.done?'Open':'Start'}</button>{!step.done&&step.review&&<button type="button" className="btn smallbtn" onClick={step.review} disabled={saving}>Mark reviewed</button>}</div>)}
   </div></>}
  </section>}
  <section className="panel">
   <div className={s.head}><div><h2>Help &amp; Support</h2><p>Guides, answers and support tickets.</p></div><div className={s.actions}><a className="btn smallbtn" href="/help/" target="_blank" rel="noreferrer">Help guides ↗</a><button type="button" className="btn smallbtn" aria-expanded={supportOpen} onClick={()=>setSupportOpen(v=>!v)}>{supportOpen?'Close support':'Support tickets'}</button></div></div>
   {supportOpen&&<><form className={s.form} onSubmit={submit}><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><label>Subject<input required maxLength={120} minLength={5} value={subject} onChange={e=>setSubject(e.target.value)}/></label><label>What can we help with?<textarea required minLength={10} maxLength={3000} value={message} onChange={e=>setMessage(e.target.value)}/></label><p className={s.muted}>Only you and verified RealVolt platform support can see this ticket. Do not include client documents, payment details or passwords.</p><button className="btn primary" disabled={busy}>{busy?'Submitting…':'Submit ticket'}</button></form>
    {supportError&&<p className={s.error} role="alert">{supportError}</p>}
    <div className={s.tickets}><div className={s.head}><h2>My tickets</h2><button className="btn smallbtn" type="button" onClick={()=>void loadTickets()}>Refresh</button></div>
    {!tickets.length&&<p className={s.muted}>No tickets yet.</p>}
    {tickets.map(t=><article className={s.ticket} key={t.id}><h3>{t.subject}</h3><p className={s.muted}>{t.category} · {t.status} · {new Date(t.created_at).toLocaleDateString('en-CA')}</p><p>{t.message}</p>{t.response&&<p><strong>RealVolt support:</strong> {t.response}</p>}</article>)}</div>
   </>}
  </section>
 </div>;
}
