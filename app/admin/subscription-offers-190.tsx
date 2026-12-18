'use client';
import {useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {annualPrice,money,validOffer,type SubscriptionOffer} from '../../lib/rv-subscription-offers-190';
import styles from './management.module.css';
type Pilot={enabled:boolean;remaining:number;closes_at:string|null;enrolled:number};
function PilotWindow({sb}:{sb:SupabaseClient}){
 const [pilot,setPilot]=useState<Pilot|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;sb.rpc('rv191_pilot_admin').then(r=>{if(!active)return;if(r.error)setError('Registration test unavailable. Install migration 191.');else setPilot(r.data as Pilot)});return()=>{active=false}},[sb]);
 async function change(enabled:boolean){if(!window.confirm(enabled?'Open the limited no-charge membership test for up to 10 new accounts over 7 days? No payments will be collected.':'Close registration test? Existing test memberships will remain active.'))return;setBusy(true);setError('');try{const r=await sb.rpc('rv191_set_pilot',{p_enabled:enabled});if(r.error)throw Error(r.error.message);setPilot(r.data as Pilot)}catch(e){setError(e instanceof Error?e.message:'Registration test update failed')}finally{setBusy(false)}}
 return <section><h4>Self-service registration test</h4><p>No payment collection, no per-user approval. Enable only in a controlled test after the Clerk and database admission checks. Close the window when testing is complete.</p>{error&&<p role="alert">{error}</p>}{pilot&&<><p>{pilot.enabled?'Open':'Closed'} · {pilot.remaining} test registrations remaining · {pilot.enrolled} completed</p>{pilot.enabled&&pilot.closes_at&&<p>Closes {new Date(pilot.closes_at).toLocaleString()}</p>}<button type="button" disabled={busy} onClick={()=>void change(!pilot.enabled)}>{pilot.enabled?'Close registration test':'Open registration test'}</button></>}</section>
}
export default function SubscriptionOffers190({sb,onSaved}:{sb:SupabaseClient;onSaved:()=>Promise<void>}){
 const [rows,setRows]=useState<SubscriptionOffer[]>([]),[draft,setDraft]=useState<SubscriptionOffer|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 async function refresh(){const r=await sb.rpc('rv190_admin_offers');if(r.error||!Array.isArray(r.data))throw Error('Subscription settings unavailable. Install migration 190.');setRows(r.data.filter(validOffer));}
 useEffect(()=>{let alive=true;sb.rpc('rv190_admin_offers').then(r=>{if(!alive)return;if(r.error||!Array.isArray(r.data))setError('Subscription settings unavailable. Install migration 190.');else setRows(r.data.filter(validOffer));});return()=>{alive=false}},[sb]);
 async function save(e:FormEvent){e.preventDefault();if(!draft||busy)return;setBusy(true);setError('');setMessage('');try{
 const r=await sb.rpc('rv190_save_offer',{p_code:draft.code,p_monthly_cents:draft.monthly_cents,p_annual_free_months:draft.annual_free_months,p_trial_days:draft.trial_days});
 if(r.error||r.data!==true)throw Error(r.error?.message||'Save failed');await refresh();await onSaved();setDraft(null);setMessage('Offer saved for future checkouts. Existing subscriptions are unchanged.');}catch(e){setError(e instanceof Error?e.message:'Save failed')}finally{setBusy(false)}}
 let preview:string|null=null;try{if(draft)preview=money(annualPrice(draft.monthly_cents,draft.annual_free_months))}catch{}
 return <section><h3>New membership offers</h3><p>CAD · Before tax · Applies to future checkout sessions only. Public paid registration is not enabled yet.</p>
 {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
 <div className={styles.cards}>{rows.map(r=><article key={r.code}><h4>{r.name}</h4><strong>{money(r.monthly_cents)} / month</strong><p>{money(r.annual_cents)} / year{r.code==='brokerage'?' per agent':''}</p><p>{r.trial_days?r.trial_days+'-day trial':'No free trial'} · {r.enabled?'Enabled':'Disabled'}</p><button type="button" disabled={busy} onClick={()=>{setDraft({...r});setMessage('')}}>Edit offer</button></article>)}</div>
 {draft&&<form className={styles.form} onSubmit={save}><h4>{draft.name}</h4><label>Monthly price (CAD){draft.code==='brokerage'?' per agent':''}<input required type="number" min="0.50" max="100000" step="0.01" value={draft.monthly_cents/100} onChange={e=>setDraft({...draft,monthly_cents:Math.round(Number(e.target.value)*100)})}/></label>
 <label>Annual discount (months free)<select value={draft.annual_free_months} onChange={e=>setDraft({...draft,annual_free_months:Number(e.target.value)})}>{[0,1,2,3,4,5,6].map(n=><option key={n} value={n}>{n===0?'No discount':n+' months free'}</option>)}</select></label>
 <label>Free trial (days; 0 disables trial)<input required type="number" min="0" max="90" step="1" value={draft.trial_days} onChange={e=>setDraft({...draft,trial_days:Number(e.target.value)})}/></label><p>Annual price: {preview||'Enter a valid monthly price'} · Card required for test checkout.</p><div className={styles.actions}><button disabled={busy||!preview}>Save offer</button><button type="button" disabled={busy} onClick={()=>setDraft(null)}>Cancel</button></div></form>}
 <PilotWindow sb={sb}/>
 </section>
}
