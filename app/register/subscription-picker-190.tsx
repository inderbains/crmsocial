'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createClient} from '@supabase/supabase-js';
import {money,validOffer,type SubscriptionOffer,type BillingInterval,type PlanCode} from '../../lib/rv-subscription-offers-190';
import styles from './subscription-picker-190.module.css';
export default function SubscriptionPicker190({initialPlan,initialInterval='month',selfService=false}:{initialPlan:PlanCode|null;initialInterval?:BillingInterval;selfService?:boolean}){
 const [offers,setOffers]=useState<SubscriptionOffer[]>([]),[interval,setInterval]=useState<BillingInterval>(initialInterval),[plan,setPlan]=useState<PlanCode|null>(initialPlan),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 useEffect(()=>{let alive=true;async function load(){try{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;if(!url||!key)throw Error();
 const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const r=await sb.rpc('rv190_public_offers');if(r.error||!Array.isArray(r.data))throw Error();if(alive)setOffers(r.data.filter(validOffer));
 }catch{if(alive)setFailed(true)}finally{if(alive)setLoading(false)}}void load();return()=>{alive=false}},[]);
 const selected=offers.find(x=>x.code===plan);
 const [email,setEmail]=useState(''),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 const [fullName,setFullName]=useState(''),[phone,setPhone]=useState(''),[brokerageName,setBrokerageName]=useState(''),[officeAddress,setOfficeAddress]=useState('');
 const submitting=useRef(false);
 const resetSelection=()=>{setAck(false);setSent(false);setError('');};
 async function register(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!selected||!ack||submitting.current)return;
  submitting.current=true;setBusy(true);setError('');
  try{
   const r=await fetch('/api/rv-registration/self-service/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,plan:selected.code,interval,acknowledged:ack,fullName,phone,brokerageName:selected.code==='brokerage'?brokerageName:'',officeAddress:selected.code==='brokerage'?officeAddress:''})});
   const result=await r.json();
   if(!r.ok||result.status!=='accepted')throw Error(typeof result.error==='string'?result.error:'Registration is temporarily unavailable.');
   setSent(true);
  }catch(e){setError(e instanceof Error?e.message:'Unable to request registration. Try again.');}
  finally{submitting.current=false;setBusy(false);}
 }
 return <section className={styles.panel}><h1>Get started with RealVolt</h1><p>Start with one calendar month free. Choose your membership and future billing schedule.</p>
 <div className={styles.period} role="group" aria-label="Billing schedule"><button type="button" aria-pressed={interval==='month'} disabled={busy||sent} onClick={()=>{setInterval('month');resetSelection()}}>Monthly</button><button type="button" aria-pressed={interval==='year'} disabled={busy||sent} onClick={()=>{setInterval('year');resetSelection()}}>Yearly</button></div>
 {loading?<p role="status">Loading membership prices…</p>:failed?<p role="alert">Membership pricing is temporarily unavailable.</p>:!offers.length?<p>No membership plans are currently available.</p>:<div className={styles.cards}>{offers.map(o=><button key={o.code} type="button" className={styles.offer} aria-pressed={plan===o.code} disabled={busy||sent} onClick={()=>{setPlan(o.code);resetSelection()}}><strong>{o.code==='agent'?'Independent agent':'Brokerage'}</strong><span className={styles.price}>{money(interval==='month'?o.monthly_cents:o.annual_cents)}</span><span>{o.code==='brokerage'?'per agent / ':''}{interval==='month'?'month':'year'} · CAD</span>{interval==='year'&&o.annual_free_months>0&&<span>Save {money(o.monthly_cents*12-o.annual_cents)} annually{o.code==='brokerage'?' per agent':''}</span>}<span className={styles.mark}>First month free</span><span className={styles.description}>{o.code==='agent'?'Your private real estate workspace':'Manage your brokerage and agent roster'}</span></button>)}</div>}
 {selected&&<p role="status">Selected: {selected.code==='agent'?'Independent agent':'Brokerage'} · {interval==='month'?'monthly':'annual'} billing.</p>}
 <p className={styles.notice}>Limited early-access registration: your free month begins when you activate your workspace. No card required, no payment, and no automatic conversion to a paid membership. Secure card collection will be enabled when Stripe is connected. Workspace access pauses at the end of the trial unless renewed.</p>
 {sent?<section className={styles.emailForm} role="status"><h2>Check your email</h2><p>If your email is eligible, you'll receive a secure link to create your account and workspace. Check your spam folder too. If you already have an account, use Log in or your original brokerage invitation.</p><button type="button" className={styles.secondary} onClick={()=>{setSent(false);setEmail('');setFullName('');setPhone('');setBrokerageName('');setOfficeAddress('');setAck(false)}}>Use a different email</button></section>:selected?<form className={styles.emailForm} onSubmit={register}>
 <h2>Create your {selected.code==='agent'?'Independent Agent':'Brokerage'} account</h2>
 <label className={styles.emailLabel}>Full name<input autoComplete="name" required maxLength={150} value={fullName} disabled={busy} onChange={e=>setFullName(e.target.value)}/></label>
 <label className={styles.emailLabel}>Phone number<input type="tel" autoComplete="tel" required maxLength={50} value={phone} disabled={busy} onChange={e=>setPhone(e.target.value)}/></label>
 {selected.code==='brokerage'&&<><label className={styles.emailLabel}>Brokerage name<input autoComplete="organization" required maxLength={100} value={brokerageName} disabled={busy} onChange={e=>setBrokerageName(e.target.value)}/></label><label className={styles.emailLabel}>Office address (optional)<input autoComplete="street-address" maxLength={300} value={officeAddress} disabled={busy} onChange={e=>setOfficeAddress(e.target.value)}/></label></>}
 <label className={styles.emailLabel}>Email address<input type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>
 <label className={styles.ack}><input type="checkbox" required checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/> <span>I understand my first month is free, starts when my workspace is activated, and no payment or recurring charge is authorized. Access pauses when the trial ends unless renewed.</span></label>
 {error&&<p className={styles.formError} role="alert">{error}</p>}
 <button type="submit" className={styles.continue} disabled={busy}>{busy?'Sending registration link…':'Continue with email'}</button>
 <p className={styles.help}>We will email a secure link to verify your email and activate your free trial.</p></form>:!loading&&!failed&&offers.length>0?<p className={styles.help}>Select a membership above to continue.</p>:null}
 {selfService&&!sent&&selected&&<a className={styles.secondaryLink} href={'/register/?plan='+selected.code+'&interval='+interval+'&pilot=1'}>Already authorized for the original test? Open test registration</a>}
 <a href="/login/">Already have an account? Log in</a>
 </section>;
}

