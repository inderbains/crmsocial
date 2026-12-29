'use client';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import s from '../launch-experience-250.module.css';
import styles from './platform.module.css';
type Metrics={observed_at:string;active_trials:number;ended_trials:number;plan_assignments:number;open_tickets:number;open_bug_reports:number;test_billing_events:number};
type Ticket={id:string;user_id:string;category:string;subject:string;message:string;status:string;response:string;created_at:string};
const filters=['Open','In progress','Resolved','All'] as const;
export default function LaunchOperations({sb,refreshKey}:{sb:SupabaseClient;refreshKey:string}){
 const [metrics,setMetrics]=useState<Metrics|null>(null),[tickets,setTickets]=useState<Ticket[]>([]),[filter,setFilter]=useState<typeof filters[number]>('Open'),[page,setPage]=useState(0),[error,setError]=useState(''),[selected,setSelected]=useState<Ticket|null>(null),[response,setResponse]=useState(''),[status,setStatus]=useState('Open'),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  const verified=await sb.rpc('rv_platform_email_verified');
  if(verified.error||verified.data!==true){setMetrics(null);setTickets([]);setSelected(null);setError('Owner verification expired. Sign in again.');return}
  let q=sb.from('rv250_support_tickets').select('id,user_id,category,subject,message,status,response,created_at').order('created_at',{ascending:false}).order('id').range(page*50,page*50+49);
  if(filter!=='All')q=q.eq('status',filter);
  const [m,t]=await Promise.all([sb.rpc('rv250_launch_metrics'),q]);
  if(m.error||t.error){setMetrics(null);setTickets([]);setSelected(null);setError('Launch metrics or support queue unavailable.');return}
  setMetrics(m.data as Metrics);setTickets(t.data||[]);setError('');
 },[sb,filter,page]);
 useEffect(()=>{void load()},[load,refreshKey]);
 function edit(ticket:Ticket){setSelected(ticket);setResponse(ticket.response);setStatus(ticket.status)}
 async function save(e:FormEvent){
  e.preventDefault();if(!selected||busy)return;setBusy(true);
  const verified=await sb.rpc('rv_platform_email_verified');
  if(verified.error||verified.data!==true){setError('Owner verification expired. Sign in again.');setSelected(null);setTickets([]);setMetrics(null);setBusy(false);return}
  const r=await sb.from('rv250_support_tickets').update({status,response:response.trim()}).eq('id',selected.id).select('id').single();
  if(r.error)setError('Could not update ticket.');else{setSelected(null);await load()}setBusy(false);
 }
 return <section className={styles.panel} style={{marginBottom:18}}>
  <div className={s.head}><div><h2>Launch operations</h2><p>Trial activity, support and database connectivity.</p></div><button type="button" onClick={()=>void load()}>Refresh</button></div>
  {error&&<p className={s.error} role="alert">{error}</p>}
  {metrics&&<><div className={styles.grid}>
   {([['Active trials',metrics.active_trials],['Ended trials',metrics.ended_trials],['Plan assignments',metrics.plan_assignments],['Unresolved tickets',metrics.open_tickets],['Open bug reports',metrics.open_bug_reports],['Test billing events',metrics.test_billing_events]] as const).map(([label,value])=><div className={styles.stat} key={label}><p>{label}</p><strong>{value.toLocaleString()}</strong></div>)}
  </div><p className={s.muted}>Metrics query successful at {new Date(metrics.observed_at).toLocaleString('en-CA')}. This confirms database access, not overall uptime. Live paid subscriptions and realized revenue are not connected; test events and assigned plans do not represent revenue.</p></>}
  <div className={s.tickets}><div className={s.head}><h2>Support queue</h2><div className={s.actions}><label>Status <select value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setPage(0);setSelected(null)}}>{filters.map(f=><option key={f}>{f}</option>)}</select></label></div></div>
   {!tickets.length&&!error&&<p className={s.muted}>No matching tickets.</p>}
   {tickets.map(t=><article key={t.id} className={s.ticket}><div className={s.head}><div><h3>{t.subject}</h3><p className={s.muted}>{t.category} · {t.status} · {new Date(t.created_at).toLocaleString('en-CA')}</p></div><button type="button" onClick={()=>edit(t)}>Manage</button></div><p>{t.message}</p><p className={s.muted}>Account ID: {t.user_id}</p>{t.response&&<p><strong>Support response:</strong> {t.response}</p>}
    {selected?.id===t.id&&<form className={s.form} onSubmit={save}><label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>{filters.filter(f=>f!=='All').map(f=><option key={f}>{f}</option>)}</select></label><label>Response to customer<textarea value={response} maxLength={3000} onChange={e=>setResponse(e.target.value)}/></label><div className={s.actions}><button disabled={busy}>{busy?'Saving…':'Save response'}</button><button type="button" onClick={()=>setSelected(null)} disabled={busy}>Cancel</button></div></form>}</article>)}
   <div className={s.actions}><button type="button" disabled={page===0} onClick={()=>{setPage(p=>p-1);setSelected(null)}}>Previous</button><span>Page {page+1}</span><button type="button" disabled={tickets.length<50} onClick={()=>{setPage(p=>p+1);setSelected(null)}}>Next</button></div>
  </div>
 </section>;
}
