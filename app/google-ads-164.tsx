'use client';
import {useEffect,useState} from 'react';
import {Link2,RefreshCw,Unplug,CheckCircle2,AlertTriangle} from 'lucide-react';
import styles from './connections-257.module.css';
import GoogleAdsManager170 from './google-ads-manager-170';
import {getSupabase} from '../lib/supabase';
type Account={customer_id:string;name:string;manager:boolean|null;currency:string|null;timezone:string|null;status:string|null;diagnostic?:{http_status:number|null;status:string;codes:string[];api_version:string}};
type Status={connected:boolean;accounts:Account[];default_customer_id:string|null;updated_at?:string};
export default function GoogleAds164({userId}:{userId:string}){const [s,setS]=useState<Status|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
async function run(action:string,customer_id?:string){const db=getSupabase();if(!db)return;setBusy(action);setError('');try{const {data,error:e}=await db.functions.invoke('google-ads-connect',{body:{action,customer_id}});if(e){let message=e.message;try{const detail=await e.context?.json();if(detail?.error)message=detail.error;}catch{}throw Error(message);}if(data?.error)throw Error(data.error);if(action==='start'){const u=new URL(data.authorization_url);if(u.origin!=='https://accounts.google.com')throw Error('Invalid authorization URL');window.location.assign(u.toString());return;}setS(data as Status);}catch(e){setError((e as Error).message);}finally{setBusy('');}}
useEffect(()=>{setS(null);void run('status');},[userId]);
const authorized=s?.connected===true;
const validDefault=authorized&&s.accounts.some(a=>a.customer_id===s.default_customer_id&&a.manager===false&&a.status==='ENABLED');
const status=error?'Check connection':s===null?'Checking…':authorized?'Authorized':'Not connected';
return <section className={styles.panel} aria-labelledby="rv257-google-title" aria-busy={!!busy}>
 <div className={styles.providerHead}>
  <div className={styles.providerTitle}>
   <span aria-hidden="true" className={styles.providerIcon+' '+styles.googleMark}>G</span>
   <div><div className={styles.titleLine}><h2 id="rv257-google-title">Google Ads</h2><span className={styles.status+' '+(error?styles.warning:authorized?styles.success:styles.neutral)}>{status}</span></div><p>Link your advertising account to view campaigns and performance.</p></div>
  </div>
  <button type="button" className={styles.primary} disabled={!!busy} onClick={()=>void run('start')}><Link2 size={17}/>{busy==='start'?'Opening Google…':authorized?'Reconnect Google Ads':'Connect Google Ads'}</button>
 </div>
 {error&&<div className={styles.alert} role="alert"><AlertTriangle size={18}/><div>{error}</div></div>}
 <div className={styles.actions}>
  <button type="button" className={styles.secondary} disabled={!!busy} onClick={()=>void run(s?.connected?'refresh':'status')}><RefreshCw size={16} className={busy==='refresh'||busy==='status'?styles.spin:undefined}/> Refresh accounts</button>
  {authorized&&<a className={styles.secondary} href="https://ads.google.com/aw/billing/summary" target="_blank" rel="noopener noreferrer">Billing &amp; payments ↗</a>}
  {authorized&&<button type="button" className={styles.danger} disabled={!!busy} onClick={()=>{if(confirm('Remove the Google Ads connection from RealVolt?'))void run('disconnect')}}><Unplug size={15}/> Disconnect</button>}
  {authorized&&s.updated_at&&<span className={styles.help}>Last refreshed {new Date(s.updated_at).toLocaleString()}</span>}
 </div>
 {busy&&<p role="status" className={styles.help}>{busy==='start'?'Opening authorization…':'Updating Google Ads…'}</p>}
 {authorized&&<div className={styles.googleAccounts}>
  {!s.accounts.length&&<p className={styles.help+' '+styles.spaced}>No directly accessible advertising accounts found. Confirm your Google Ads login.</p>}
  {s.accounts.map(a=><div className={styles.googleAccount} key={a.customer_id}>
   <div className={styles.accountRow}>
    <div className={styles.assetName}><strong>{a.name||a.customer_id}</strong><span>{a.customer_id} · {a.manager===true?'Manager account':a.manager===false?'Advertising account':'Details unavailable'} · {a.status||'Unknown status'} {a.currency||''} {a.timezone||''}</span></div>
    {s.default_customer_id===a.customer_id?<span className={styles.default}><CheckCircle2 size={14}/> Default</span>:<button type="button" className={styles.smallButton} disabled={!!busy||a.manager!==false||a.status!=='ENABLED'} onClick={()=>void run('default',a.customer_id)}>Set default</button>}
   </div>
   {a.diagnostic&&<div className={styles.alert} role="status"><AlertTriangle size={17}/><div><strong>Account details diagnostic</strong><p>Google API version: {a.diagnostic.api_version} · HTTP {a.diagnostic.http_status??'unavailable'} · {a.diagnostic.status}</p>{a.diagnostic.codes.length>0&&<p>Error codes: {a.diagnostic.codes.join(', ')}</p>}<p>Default selection is blocked until Google confirms this is an enabled advertising account. Refresh after resolving the reported error.</p></div></div>}
  </div>)}
 </div>}
 <GoogleAdsManager170 key={userId+":"+(s?.default_customer_id||"")+":"+validDefault} enabled={validDefault}/>
 <details className={styles.details}><summary>Google Ads connection help</summary><div><p>Choose an enabled advertising account as your default. Only directly accessible accounts are shown. Manager-account child discovery and automatic CRM lead capture are not included yet.</p><p>Disconnect removes local access; revoke the app in your Google Account if you also want to remove Google's grant. No paid campaign activation, budget changes or new spending are enabled in this pilot.</p></div></details>
</section>}

