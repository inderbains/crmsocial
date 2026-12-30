'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import {createClient} from '@supabase/supabase-js';
import {ArrowLeft,ArrowRight,Building2,Check,Mail,ShieldCheck,UserRound} from 'lucide-react';
import {money,validOffer,brokerageTotal,registrationHref,type SubscriptionOffer,type BillingInterval,type PlanCode} from '../../lib/rv-subscription-offers-190';
import styles from './subscription-picker-190.module.css';

export default function SubscriptionPicker190({initialPlan,initialInterval='month',selfService=false,accountStep=false,initialSeats=10}:{initialPlan:PlanCode|null;initialInterval?:BillingInterval;selfService?:boolean;accountStep?:boolean;initialSeats?:number}){
 const [offers,setOffers]=useState<SubscriptionOffer[]>([]),[interval,setInterval]=useState<BillingInterval>(initialInterval),[plan]=useState<PlanCode|null>(initialPlan),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false);
 useEffect(()=>{let alive=true;async function load(){try{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;if(!url||!key)throw Error();
 const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const r=await sb.rpc('rv190_public_offers');if(r.error||!Array.isArray(r.data))throw Error();if(alive)setOffers(r.data.filter(validOffer));
 }catch{if(alive)setFailed(true)}finally{if(alive)setLoading(false)}}void load();return()=>{alive=false}},[]);
 const selected=offers.find(x=>x.code===plan);
 const [email,setEmail]=useState(''),[ack,setAck]=useState(false),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState('');
 const [fullName,setFullName]=useState(''),[phone,setPhone]=useState(''),[brokerageName,setBrokerageName]=useState(''),[officeAddress,setOfficeAddress]=useState('');
 const [seats,setSeats]=useState(String(initialSeats));
 const seatCount=Number(seats),validSeats=Number.isSafeInteger(seatCount)&&seatCount>=1&&seatCount<=9999;
 const submitting=useRef(false);
 const successHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(sent)successHeading.current?.focus()},[sent]);
 
 async function register(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(!accountStep||!selected||!ack||submitting.current)return;
  submitting.current=true;setBusy(true);setError('');
  try{
   const r=await fetch('/api/rv-registration/self-service/',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,plan:selected.code,interval,acknowledged:ack,fullName,phone,brokerageName:selected.code==='brokerage'?brokerageName:'',officeAddress:selected.code==='brokerage'?officeAddress:''})});
   const result=await r.json();
   if(!r.ok||result.status!=='accepted')throw Error(typeof result.error==='string'?result.error:'Registration is temporarily unavailable.');
   setSent(true);
  }catch(e){setError(e instanceof Error?e.message:'Unable to request registration. Try again.');}
  finally{submitting.current=false;setBusy(false);}
 }
 const features=(code:PlanCode)=>code==='agent'?['CRM and lead pipeline','SignVolt electronic signatures','Open Houses and QR lead capture','Social Studio & content calendar','Paid advertising planning tools','Email Centre']:['Everything in Independent Agent','Transactions & Back Office','Agent onboarding & management','Trust and commission workflows','Brokerage reporting & permissions'];
 const planTitle=(code:PlanCode)=>code==='agent'?'Independent Agent':'Brokerage';
 const price=(o:SubscriptionOffer)=>money(interval==='month'?o.monthly_cents:o.annual_cents);
 const annualSaving=offers.length>0&&offers.every(o=>o.annual_free_months===offers[0].annual_free_months)?offers[0].annual_free_months:0;
 const brokerage=offers.find(o=>o.code==='brokerage');
 const quote=(o:SubscriptionOffer)=>validSeats?money(brokerageTotal(o,seatCount,interval)):'—';
 const terms=<div className={styles.notice}><ShieldCheck size={24} aria-hidden="true"/><div><strong>First month free</strong><p>Your free month starts when you activate your workspace. No card required, no payment, and no automatic conversion to a paid membership. Access pauses when the trial ends unless renewed.</p></div></div>;
 if(!accountStep||!plan)return <section className={styles.panel}>
  <div className={styles.hero}>
   <h1>Choose your RealVolt plan.</h1>
   <p>Everything you need to run your real estate business, in one workspace.</p>
  </div>
  <div className={styles.billingBar}>
   <span className={styles.trialLabel}><ShieldCheck size={18} aria-hidden="true"/> First month free · No credit card required</span>
   <div className={styles.period} role="group" aria-label="Billing schedule">
    <button type="button" aria-pressed={interval==='month'} onClick={()=>setInterval('month')}>Monthly</button>
    <button type="button" aria-pressed={interval==='year'} onClick={()=>setInterval('year')}>Yearly {annualSaving>0&&<span className={styles.discount}>Save {Math.round(annualSaving/12*100)}%</span>}</button>
   </div>
  </div>
  {loading?<p className={styles.placeholder} role="status">Loading membership prices…</p>:failed?<p className={styles.formError} role="alert">Membership pricing is temporarily unavailable. Please refresh to try again.</p>:!offers.length?<p className={styles.placeholder}>No membership plans are currently available.</p>:
   <div className={styles.cards} aria-label="Membership plans">
    {offers.map(o=><article key={o.code} className={styles.offer+' '+(o.code==='brokerage'?styles.officeOffer:'')} aria-labelledby={'plan-'+o.code}>
     <div className={styles.offerHead}><span className={styles.planIcon}>{o.code==='agent'?<UserRound size={23} aria-hidden="true"/>:<Building2 size={23} aria-hidden="true"/>}</span><h2 id={'plan-'+o.code}>{planTitle(o.code)}</h2></div>
     <p className={styles.description}>{o.code==='agent'?'A private workspace for your clients, marketing and day-to-day business.':'A connected workspace for your entire brokerage, with agent management and Back Office.'}</p>
     <div className={styles.rate}><span className={styles.price}>{price(o)}</span><span className={styles.unit}>CAD / {o.code==='brokerage'?'per agent / ':''}{interval==='month'?'month':'year'}</span></div>
     {interval==='year'&&o.annual_free_months>0&&<p className={styles.saving}>{o.annual_free_months} months of annual billing savings</p>}
     <a className={styles.planAction} href={registrationHref(o.code,interval,true,validSeats?seatCount:10)}>Start {o.code==='agent'?'agent':'brokerage'} free trial <ArrowRight size={18} aria-hidden="true"/></a>
     <div className={styles.featureList}><strong>{o.code==='agent'?'Included in your workspace':'Everything you need to manage your office'}</strong><ul>{features(o.code).map(feature=><li key={feature}><Check size={17} aria-hidden="true"/>{feature}</li>)}</ul></div>
    </article>)}
   </div>}
  {brokerage&&<div className={styles.calculator}>
   <div><h2>Estimate your brokerage cost</h2><p>Enter your expected number of agents. Every billable seat is the same price.</p></div>
   <label className={styles.seatField}>Agent seats<input type="number" min={1} max={9999} step={1} value={seats} onChange={e=>setSeats(e.target.value)} aria-invalid={!validSeats}/></label>
   <div className={styles.estimate} aria-live="polite"><span>Estimated {interval==='month'?'monthly':'annual'} total</span><strong>{quote(brokerage)}</strong><small>CAD · before taxes</small></div>
  </div>}
  {terms}
  <p className={styles.login}>Already have an account? <a href="/login/">Log in</a></p>
 </section>;
 return <section className={styles.panel+' '+styles.accountPanel}>
  <a className={styles.backLink} href={registrationHref(plan,interval,false,validSeats?seatCount:10)}><ArrowLeft size={17} aria-hidden="true"/> Change membership</a>
  <div className={styles.hero}><h1>Let's create your account.</h1><p>Start your free month as {plan==='agent'?'an independent agent':'a brokerage'}.</p></div>
  {selected&&<div className={styles.summary}><span className={styles.planIcon}>{plan==='agent'?<UserRound size={23} aria-hidden="true"/>:<Building2 size={23} aria-hidden="true"/>}</span><div><strong>{planTitle(plan)}</strong><span>{interval==='month'?'Monthly':'Yearly'} billing preference</span></div><div className={styles.summaryRate}><strong>{plan==='brokerage'?quote(selected):price(selected)}</strong><span>{plan==='brokerage'?'Estimated for '+(validSeats?seatCount:'—')+' seats · ':''}{interval==='month'?'per month':'per year'} · CAD</span></div></div>}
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
      <h2>Your details</h2>
      <p className={styles.help}>We'll send a secure link to choose Google or email and password.</p>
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
    </form>:<section className={styles.emailForm+" "+styles.empty}><UserRound size={30} aria-hidden="true"/><h2>Create your account</h2><p>{loading?'Your membership options are loading.':failed?'Please refresh when membership pricing is available.':offers.length?'The selected membership is unavailable. Change membership to continue.':'Registration is temporarily unavailable.'}</p></section>}
    {selfService&&!sent&&selected&&<a className={styles.secondaryLink} href={'/register/?plan='+selected.code+'&interval='+interval+'&pilot=1'}>Original test registration</a>}
    <p className={styles.login}>Already have an account? <a href="/login/">Log in</a></p>
   </div>
   {terms}
 </section>;
}
