'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createClient} from '@supabase/supabase-js';
import {ArrowRight,Building2,Check,Mail,ShieldCheck,UserRound} from 'lucide-react';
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
 const successHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(sent)successHeading.current?.focus()},[sent]);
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
 return <section className={styles.panel}>
  <div className={styles.hero}>
   <h1>Start your RealVolt workspace.</h1>
   <p>One calendar month free. Choose the membership that fits your business.</p>
  </div>
  <div className={styles.layout}>
   <section className={styles.planPane} aria-labelledby="rv-membership-options">
    <div className={styles.sectionHead}>
     <h2 id="rv-membership-options">Choose your membership</h2>
     <div className={styles.period} role="group" aria-label="Billing schedule">
      <button type="button" aria-pressed={interval==='month'} disabled={busy||sent} onClick={()=>{setInterval('month');resetSelection()}}>Monthly</button>
      <button type="button" aria-pressed={interval==='year'} disabled={busy||sent} onClick={()=>{setInterval('year');resetSelection()}}>Yearly</button>
     </div>
    </div>
    {loading?<p className={styles.placeholder} role="status">Loading membership prices…</p>:failed?<p className={styles.formError} role="alert">Membership pricing is temporarily unavailable. Please refresh to try again.</p>:!offers.length?<p className={styles.placeholder}>No membership plans are currently available.</p>:
    <div className={styles.cards} role="group" aria-label="Membership plans">
     {offers.map(o=><button key={o.code} type="button" className={styles.offer} aria-pressed={plan===o.code} disabled={busy||sent} onClick={()=>{setPlan(o.code);resetSelection()}}>
      <span className={styles.offerHead}><span className={styles.planIcon}>{o.code==='agent'?<UserRound size={20} aria-hidden="true"/>:<Building2 size={20} aria-hidden="true"/>}</span><strong>{o.code==='agent'?'Independent agent':'Brokerage'}</strong><span className={styles.selection} aria-hidden="true">{plan===o.code&&<Check size={15} strokeWidth={3}/>}</span></span>
      <span className={styles.rate}><span className={styles.price}>{money(interval==='month'?o.monthly_cents:o.annual_cents)}</span><span className={styles.unit}>{o.code==='brokerage'?'per agent / ':''}{interval==='month'?'month':'year'} · CAD</span></span>
      {interval==='year'&&o.annual_free_months>0&&<span className={styles.saving}>Save {money(o.monthly_cents*12-o.annual_cents)} annually{o.code==='brokerage'?' per agent':''}</span>}
      <span className={styles.description}>{o.code==='agent'?'Your private real estate workspace':'Manage your brokerage and agent roster'}</span>
     </button>)}
    </div>}
    <div className={styles.notice}>
     <ShieldCheck size={24} aria-hidden="true"/>
     <div><strong>First month free</strong><p>Your free month begins when you activate your workspace. No card required, no payment, and no automatic conversion to a paid membership. Access pauses when the trial ends unless renewed.</p></div>
    </div>
   </section>
   <div className={styles.details}>
    {sent?<section className={styles.emailForm} role="status">
     <div className={styles.successIcon}><Mail size={28} aria-hidden="true"/></div>
     <h2 ref={successHeading} tabIndex={-1}>Check your email</h2>
     <p>If your email is eligible, a secure signup link will arrive at <strong className={styles.emailAddress}>{email}</strong>. Check your spam folder as well.</p>
     <div className={styles.nextStep}>
      <strong><Check size={15} aria-hidden="true"/> Open your secure signup link</strong>
      <p>Continue with Google using the same email address, or create a password. Then complete your workspace activation to start your free month.</p>
     </div>
     <p className={styles.help}>Already a member? Log in or use your original brokerage invitation instead.</p>
     <button type="button" className={styles.secondary} onClick={()=>{setSent(false);setEmail('');setFullName('');setPhone('');setBrokerageName('');setOfficeAddress('');setAck(false)}}>Use a different email</button>
    </section>:selected?<form className={styles.emailForm} onSubmit={register}>
     <div className={styles.formHeading}>
      <h2>Create your account</h2>
      <p className={styles.help} role="status"><strong>{selected.code==='agent'?'Independent agent':'Brokerage'}</strong> · {interval==='month'?'Monthly':'Yearly'} billing preference</p>
     </div>
     <div className={styles.fields}>
      <label className={styles.emailLabel}>Full name<input autoComplete="name" required maxLength={150} placeholder="Your full name" value={fullName} disabled={busy} onChange={e=>setFullName(e.target.value)}/></label>
      <label className={styles.emailLabel}>Phone number<input type="tel" autoComplete="tel" required maxLength={50} placeholder="(604) 555-0100" value={phone} disabled={busy} onChange={e=>setPhone(e.target.value)}/></label>
      {selected.code==='brokerage'&&<><label className={styles.emailLabel}>Brokerage name<input autoComplete="organization" required maxLength={100} placeholder="Your brokerage name" value={brokerageName} disabled={busy} onChange={e=>setBrokerageName(e.target.value)}/></label><label className={styles.emailLabel}>Office address <span className={styles.optional}>(optional)</span><input autoComplete="street-address" maxLength={300} placeholder="Your office address" value={officeAddress} disabled={busy} onChange={e=>setOfficeAddress(e.target.value)}/></label></>}
      <label className={styles.emailLabel}>Email address<input type="email" autoComplete="email" required maxLength={254} placeholder="you@example.com" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)}/></label>
     </div>
     <label className={styles.ack}><input type="checkbox" required checked={ack} disabled={busy} onChange={e=>setAck(e.target.checked)}/> <span>I understand my first month is free, starts when my workspace is activated, and no payment or recurring charge is authorized. Access pauses when the trial ends unless renewed.</span></label>
     {error&&<p className={styles.formError} role="alert">{error}</p>}
     <button type="submit" className={styles.continue} disabled={busy}>{busy?'Sending secure link…':'Send secure signup link'}{!busy&&<ArrowRight size={18} aria-hidden="true"/>}</button>
     <div className={styles.nextStep}><Mail size={18} aria-hidden="true"/><div><strong>What happens next?</strong><p>Open the link in your email to continue with Google or create a password for that same email address.</p></div></div>
    </form>:<section className={styles.emailForm+" "+styles.empty}><UserRound size={30} aria-hidden="true"/><h2>Create your account</h2><p>{loading?'Your membership options are loading.':failed?'Please refresh when membership pricing is available.':offers.length?'Select a membership to continue.':'Registration is temporarily unavailable.'}</p></section>}
    {selfService&&!sent&&selected&&<a className={styles.secondaryLink} href={'/register/?plan='+selected.code+'&interval='+interval+'&pilot=1'}>Already authorized for the original test? Open test registration</a>}
    <p className={styles.login}>Already have an account? <a href="/login/">Log in</a></p>
   </div>
  </div>
 </section>;
}
