'use client';
import {useEffect,useState} from 'react';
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
 return <section className={styles.panel}><h1>Get started with RealVolt</h1><p>Choose a membership and billing schedule.</p>
 <div className={styles.period} role="group" aria-label="Billing schedule"><button type="button" aria-pressed={interval==='month'} onClick={()=>setInterval('month')}>Monthly</button><button type="button" aria-pressed={interval==='year'} onClick={()=>setInterval('year')}>Yearly</button></div>
 {loading?<p role="status">Loading membership prices…</p>:failed?<p role="alert">Membership pricing is temporarily unavailable.</p>:!offers.length?<p>No membership plans are currently available.</p>:<div className={styles.cards}>{offers.map(o=><button key={o.code} type="button" className={styles.offer} aria-pressed={plan===o.code} onClick={()=>setPlan(o.code)}><strong>{o.code==='agent'?'Independent agent':'Brokerage'}</strong><span className={styles.price}>{money(interval==='month'?o.monthly_cents:o.annual_cents)}</span><span>{o.code==='brokerage'?'per agent / ':''}{interval==='month'?'month':'year'} · CAD</span>{interval==='year'&&o.annual_free_months>0&&<span>Save {money(o.monthly_cents*12-o.annual_cents)} annually{o.code==='brokerage'?' per agent':''}</span>}{o.trial_days>0&&<span>{o.trial_days} days free when checkout opens</span>}<span className={styles.description}>{o.code==='agent'?'Your private real estate workspace':'Manage your brokerage and agent roster'}</span></button>)}</div>}
 {selected&&<p role="status">Selected: {selected.code==='agent'?'Independent agent':'Brokerage'} · {interval==='month'?'monthly':'annual'} billing.</p>}
 {selfService?<><p className={styles.notice}>Limited no-charge registration test. The displayed prices are future billing preferences, not a charge or subscription. No card required.</p>{selected&&<a className={styles.continue} href={'/register/?plan='+selected.code+'&interval='+interval+'&pilot=1'}>Create {selected.code==='agent'?'agent':'brokerage'} account</a>}</>:<p className={styles.notice}>Online paid registration is not available yet. No payment will be collected from this screen. Existing invitations may still be opened from your email.</p>}<a href="/login/">Already have an account? Log in</a>
 </section>;
}
