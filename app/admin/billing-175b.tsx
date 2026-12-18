'use client';
import {useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {money,type BillingInterval} from '../../lib/rv-subscription-offers-190';
type Quote={kind:string;plan:string;unit_cents:number;members:number;free_members:number;estimated_cents:number;checkout_allowed:boolean;banned:boolean;interval:BillingInterval;interval_cents:number;trial_days:number};
export default function Billing175B({sb,user}:{sb:SupabaseClient;user:string}){
 const [q,setQ]=useState<Quote|null>(null),[interval,setInterval]=useState<BillingInterval>('month'),[busy,setBusy]=useState(false),[msg,setMsg]=useState(''),[url,setUrl]=useState('');
 async function run(checkout:boolean){setBusy(true);setMsg('');setUrl('');try{
 if(checkout){const r=await sb.functions.invoke('rv-saas-checkout',{body:{user_id:user,interval}});if(r.error||!r.data?.test_mode||typeof r.data.url!=='string'||new URL(r.data.url).origin!=='https://checkout.stripe.com')throw Error('Test checkout unavailable');setUrl(r.data.url);}
 else{setQ(null);const r=await sb.rpc('rv190_test_quote',{p_user:user,p_interval:interval});if(r.error)throw r.error;setQ(r.data as Quote);}}catch(e){setMsg(e instanceof Error?e.message:'Billing request failed');}finally{setBusy(false);}}
 return <section><h4>RealVolt subscription billing — TEST ONLY</h4><p>Estimates before tax. No live charge or access change.</p>
 <label>Billing schedule<select disabled={busy} value={interval} onChange={e=>{setInterval(e.target.value==='year'?'year':'month');setQ(null);setUrl('');}}><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
 <button disabled={busy} onClick={()=>void run(false)}>Refresh subscription estimate</button>{q&&<><p>{q.plan} · {money(q.interval_cents)} per {q.interval} · {q.members} registered account(s), {q.free_members} complimentary</p><p>Estimated total: {money(q.interval_cents*(q.members-q.free_members))} per {q.interval}</p><p>{q.trial_days?q.trial_days+'-day trial; card required':'No free trial'}</p><button disabled={busy||!q.checkout_allowed} onClick={()=>void run(true)}>Prepare test checkout</button>{q.kind==='brokerage'&&<p>Brokerage seat estimate only; confirmed billable roster required before checkout.</p>}</>}
 {url&&<p><a href={url} target="_blank" rel="noopener noreferrer">Open Stripe test checkout</a></p>}{msg&&<p role="alert">{msg}</p>}</section>
}
