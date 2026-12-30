'use client';
import {useState} from 'react';
import {getSupabase} from '../lib/supabase';
import {BarChart3,AlertTriangle} from 'lucide-react';
import styles from './connections-257.module.css';
type Campaign={id:string;name:string;status:string;channel:string;budget:string|null;shared:boolean;metrics:{impressions?:string;clicks?:string;costMicros?:string;conversions?:number}|null};
type Result={customer_id:string;currency:string;campaigns:Campaign[];limited:boolean};
export default function GoogleAdsManager170({enabled=true}:{enabled?:boolean}){const [result,setResult]=useState<Result|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
async function run(action:'list'|'pause',campaign_id?:string){const db=getSupabase();if(!enabled||!db)return;setBusy(true);setError('');try{const invoke=async(a:string)=>{const {data,error:e}=await db.functions.invoke('google-ads-manage',{body:{action:a,campaign_id,confirm:a==='pause'}});if(e){let msg=e.message;try{const d=await e.context?.json();msg=[d.error,d.diagnostic?.status,...(d.diagnostic?.codes||[])].filter(Boolean).join(' · ')||msg;}catch{}throw Error(msg);}if(data?.error)throw Error(data.error);return data;};if(action==='pause')await invoke('pause');setResult(await invoke('list'));}catch(e){setError((e as Error).message);setResult(null);}finally{setBusy(false);}}
const money=(v:string|undefined|null)=>v==null?'—':`${(Number(v)/1e6).toLocaleString(undefined,{maximumFractionDigits:2})} ${result?.currency||''}`;
return <div className={styles.manager}>
 <div className={styles.accountRow}><div><h3>Campaigns & performance</h3><p>{enabled?'View 30-day results and pause existing campaigns.':'Connect Google Ads and set an enabled default account first.'}</p></div><button type="button" className={styles.secondary} disabled={busy||!enabled} onClick={()=>void run('list')}><BarChart3 size={16}/>{busy?'Loading…':result?'Refresh campaigns':'Load campaigns'}</button></div>
 {error&&<div className={styles.alert} role="alert"><AlertTriangle size={17}/>{error}</div>}
 {enabled&&result&&<><p>Account {result.customer_id} · {result.currency}</p>{result.limited&&<p>Pilot limited to 200 campaigns; results may be incomplete.</p>}{!result.campaigns.length&&<p>No campaigns found.</p>}{result.campaigns.map(c=><div key={c.id} className={styles.campaign}>
  <div className={styles.accountRow}><div><strong>{c.name}</strong><p>{c.channel} · {c.status} · Budget {money(c.budget)}{c.shared?' (shared)':''}</p></div>{c.status==='ENABLED'&&<button type="button" className={styles.danger} disabled={busy} onClick={()=>{if(window.confirm(`Pause ${c.name}? This stops campaign delivery.`))void run('pause',c.id)}}>Pause campaign</button>}</div>
  <div className={styles.metrics}>{[['30-day spend',money(c.metrics?.costMicros)],['Impressions',c.metrics?.impressions??'—'],['Clicks',c.metrics?.clicks??'—'],['Conversions',c.metrics?.conversions??'—']].map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
 </div>)}</>}
 </div>}
