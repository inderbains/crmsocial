'use client';
import {useEffect,useState} from 'react';import {getSupabase} from '../lib/supabase';import type {OfficeAgent} from '../lib/office';import {cad,cents} from '../lib/agent-reports';
import AgentPerformanceSummary from './agent-performance-summary';
import AgentMarketingEditor from './agent-marketing-editor';
import BrokerageAgreementPanel from './brokerage-agreement';
type AgentAccountView='all'|'profile'|'financial';
export default function AgentAccount({userId,notify,view='all'}:{userId:string;notify:(s:string)=>void;view?:AgentAccountView}){
 const showProfile=view!=='financial',showFinancial=view!=='profile';
 const db=getSupabase()!;const [profiles,setProfiles]=useState<OfficeAgent[]>([]),[bills,setBills]=useState<any[]>([]),[payouts,setPayouts]=useState<any[]>([]),[address,setAddress]=useState(''),[gstNumber,setGstNumber]=useState(''),[payee,setPayee]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [trial,setTrial]=useState<{state:string;started_at:string;ends_at:string}|null>(null);
 useEffect(()=>{let live=true;setTrial(null);if(!showProfile)return;db.rpc('rv205_trial_status').then(r=>{if(live&&!r.error&&r.data?.ends_at)setTrial(r.data)});return()=>{live=false}},[db,userId,showProfile]);
 const [performanceDeals,setPerformanceDeals]=useState<any[]>([]),[performanceAllocations,setPerformanceAllocations]=useState<any[]>([]),[performanceError,setPerformanceError]=useState('');
 useEffect(()=>{
  let live=true;
  const current=profiles.find(p=>p.user_id===userId);
  if(!showFinancial||!current){setPerformanceDeals([]);setPerformanceAllocations([]);return()=>{live=false}}
  void(async()=>{try{
   const rows:any[]=[];
   for(let offset=0;;offset+=1000){
    const r=await db.from('deal_files').select('id,user_id,brokerage_id,kind,review_status,listing_date,created_at,rv_stage,rv_firm_date,rv_completed_date,sale_price').eq('user_id',userId).eq('brokerage_id',current.brokerage_id).range(offset,offset+999);
    if(r.error)throw r.error;rows.push(...(r.data||[]));if((r.data||[]).length<1000)break;
   }
   const allocs:any[]=[];
   for(let i=0;i<rows.length;i+=150){
    const ids=rows.slice(i,i+150).map(d=>d.id);
    const r=await db.from('agent_commission_allocations').select('deal_id,commission_before_gst').in('deal_id',ids);
    if(r.error)throw r.error;allocs.push(...(r.data||[]));
   }
   if(live){setPerformanceDeals(rows);setPerformanceAllocations(allocs);setPerformanceError('')}
  }catch(e){if(live){setPerformanceError('Performance totals are temporarily unavailable: '+String((e as Error).message));setPerformanceDeals([]);setPerformanceAllocations([])}}})();
  return()=>{live=false};
 },[userId,profiles,showFinancial]);
 async function load(){const r=await db.from('office_agents').select('*').order('created_at');if(r.error){setError('Install the agent-management migrations to enable account onboarding.');return}const me=await db.auth.getUser();const own=r.data.filter(p=>p.user_id===userId||p.status==='Invited'&&p.email===me.data.user?.email?.toLowerCase());setProfiles(own);const p=own[0];if(p){setAddress(p.mailing_address);setGstNumber(p.gst_number);setPayee(p.payee_name)}if(!showFinancial){setBills([]);setPayouts([]);return;}const [b,a]=await Promise.all([db.from('agent_monthly_bills').select('*').order('billing_month',{ascending:false}),db.from('agent_payouts').select('*').order('created_at',{ascending:false})]);setBills(b.data||[]);setPayouts(a.data||[])}
 useEffect(()=>{void load()},[userId,showFinancial]);
 async function card(profile_id:string,action:string){setBusy(true);try{const r=await db.functions.invoke('agent-office',{body:{action,profile_id}});if(r.error){let message=r.error.message;try{message=(await r.error.context.json()).error||message}catch{}throw new Error(message)}if(r.data.error)throw new Error(r.data.error);if(!/^https:\/\/(checkout|billing)\.stripe\.com\//.test(r.data.url))throw new Error('Invalid payment URL');location.assign(r.data.url)}catch(e){notify((e as Error).message)}finally{setBusy(false)}}
 return <>
  <h1>{view==='financial'?'Agent earnings & fees':'My profile & billing'}</h1>
  {showProfile&&<>{trial&&<section className="panel"><h2>{trial.state==='trialing'?'One-month free trial':trial.state==='extended'?'Complimentary access':'Trial ended'}</h2><p>Trial ends {new Date(trial.ends_at).toLocaleString('en-CA',{timeZoneName:'short'})}. No card or automatic payments are authorized.</p></section>}<AgentMarketingEditor userId={userId} notify={notify}/></>}
  {error&&<div className="notice">{error}</div>}
  {showFinancial&&<>{profiles.some(p=>p.user_id===userId)&&<AgentPerformanceSummary linked deals={performanceDeals} allocations={performanceAllocations} payouts={payouts.filter(p=>profiles.some(a=>a.user_id===userId&&a.id===p.profile_id))}/>} {performanceError&&<div className="notice" role="alert">{performanceError}</div>}</>}
  {!profiles.length&&!error&&<p>No brokerage invitation is linked to this account. Ask your brokerage to invite your sign-in email.</p>}
  {profiles.map(p=><section className="panel" key={p.id} style={{marginTop:20}}><h2>{p.full_name}</h2><p>{p.email} · {p.status}</p>
   {showFinancial&&<><p>Agent split: {p.agent_split}% · Brokerage: {100-Number(p.agent_split)}%</p><p>Monthly office fee: {cad(cents(p.monthly_office_fee))} · Software: {cad(cents(p.monthly_software_fee))} · Board: {cad(cents(p.monthly_board_fee))} · Plus GST at {p.fee_gst_rate}%</p><p>Collection: {p.billing_method} · Start: {p.start_date}</p></>}
   {showProfile&&<>{p.notes&&<p style={{whiteSpace:'pre-wrap'}}>{p.notes}</p>}{p.status==='Invited'?<p>Open your secure brokerage invitation email and complete the agreement before activating the account.</p>:p.billing_method==='Credit card'&&<div className="actions"><button className="btn primary" disabled={busy} onClick={()=>void card(p.id,'checkout')}>Set up recurring card payment</button><button className="btn" disabled={busy} onClick={()=>void card(p.id,'portal')}>Manage card / subscription</button></div>}{p.user_id===userId&&<BrokerageAgreementPanel key={'agreement-'+p.id} profileId={p.id} status={p.status} notify={notify}/>}{p.status==='Active'&&<form onSubmit={async e=>{e.preventDefault();setBusy(true);const r=await db.rpc('complete_my_agent_details',{agent_address:address,agent_gst_number:gstNumber,agent_payee:payee});notify(r.error?r.error.message:'Profile details saved');if(!r.error)await load();setBusy(false)}}><h3>Complete your payment profile</h3>{[['address','Mailing address',address,setAddress],['gst','GST registration number',gstNumber,setGstNumber],['payee','Cheque payee name',payee,setPayee]].map(([id,label,value,setter])=><div className="field" key={String(id)}><label htmlFor={'self-'+id}>{String(label)}</label><input id={'self-'+id} value={String(value||'')} onChange={e=>(setter as (s:string)=>void)(e.target.value)}/></div>)}<button className="btn" disabled={busy}>Save payment profile</button></form>}</>}
  </section>)}
  {showProfile&&<section className="panel" style={{marginTop:20}}><details><summary>Set your account password</summary><form onSubmit={async e=>{e.preventDefault();setBusy(true);const password=String(new FormData(e.currentTarget).get('password'));const r=await db.auth.updateUser({password});notify(r.error?r.error.message:'Password updated');setBusy(false)}}><input aria-label="New password" name="password" type="password" minLength={8} required autoComplete="new-password"/><button className="btn" disabled={busy}>Save password</button></form></details></section>}
  {showFinancial&&<section className="panel" style={{marginTop:20}}>
   <h2>Monthly fees</h2>{bills.filter(b=>profiles.some(p=>p.id===b.profile_id)).map(b=><div className="draftrow" key={b.id}><span>{b.billing_month} · {b.category}</span><span>{cad(cents(b.amount)+cents(b.gst))} · {b.status} · {b.collection_method}</span></div>)}
   <h2>Commission payments</h2>{payouts.filter(a=>profiles.some(p=>p.id===a.profile_id)).map(p=><div className="draftrow" key={p.id}><span>{p.status} · {p.paid_date||'Not paid'} · {p.payment_reference||''}</span><b>{cad(cents(p.net))}</b></div>)}
  </section>}
 </>;
}
