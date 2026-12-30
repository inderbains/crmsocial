'use client';
import {useEffect,useState} from 'react';
import {Facebook,Instagram,Megaphone,Link2,ShieldCheck,RefreshCw,AlertTriangle,CheckCircle2,Building2,UserCircle2,Unplug,ArrowUpRight} from 'lucide-react';
import GoogleAds164 from './google-ads-164';
import type {SupabaseClient} from '@supabase/supabase-js';
import {getSupabase} from '../lib/supabase';
import styles from './connections-257.module.css';

type Connection={id:string;owner_user_id:string;connection_scope:'agent'|'brokerage';brokerage_id:string|null;meta_user_name:string;meta_user_id:string;connection_status:string;granted_scopes:string[];connected_at:string};
type Asset={id:string;connection_id:string;asset_type:'facebook_page'|'instagram_account'|'ad_account';meta_asset_id:string;asset_name:string;status:string;is_default:boolean;extra:Record<string,string>};
const platforms=[
 {type:'facebook_page',label:'Facebook',description:'Pages for posts',Icon:Facebook,tone:'facebook'},
 {type:'instagram_account',label:'Instagram',description:'Professional accounts',Icon:Instagram,tone:'instagram'},
 {type:'ad_account',label:'Meta Ads',description:'Advertising accounts',Icon:Megaphone,tone:'ads'}
] as const;
const requiredScopes={facebook_page:'pages_manage_posts',instagram_account:'instagram_content_publish',ad_account:'ads_management'};
export default function MetaConnections({userId,notify,onOpenAds,initialScope='agent',database,pilotReadOnly=false,surface='all'}:{surface?:'all'|'organic'|'ads';userId:string;notify:(s:string)=>void;onOpenAds:()=>void;initialScope?:'agent'|'brokerage';database?:SupabaseClient;pilotReadOnly?:boolean}){
 const db=database??getSupabase();
 const [connections,setConnections]=useState<Connection[]>([]);
 const [assets,setAssets]=useState<Asset[]>([]);
 const [officeId,setOfficeId]=useState<string|null>(null);
 const [officeName,setOfficeName]=useState('Brokerage');
 const scope=initialScope;
 const organic=surface==='organic',ads=surface==='ads';
 const visiblePlatforms=organic?platforms.filter(p=>p.type!=='ad_account'):platforms;
 const [busy,setBusy]=useState('');
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 async function refresh(){if(!db)return;setLoading(true);setError('');setOfficeId(null);
  const [a,b]=await Promise.all([
   (pilotReadOnly?db.from('rv_meta_connections').select('id,owner_user_id,connection_scope,brokerage_id,meta_user_name,meta_user_id,connection_status,granted_scopes,connected_at').eq('connection_scope','agent').eq('owner_user_id',userId).order('connected_at',{ascending:false}):db.from('rv_meta_connections').select('id,owner_user_id,connection_scope,brokerage_id,meta_user_name,meta_user_id,connection_status,granted_scopes,connected_at').order('connected_at',{ascending:false})),
   db.from('brokerage_members').select('brokerage_id,role,brokerages(name)').eq('user_id',userId).maybeSingle(),
  ]);
  if(a.error)setError(`Meta connection database is not ready. Run migration 018. (${a.error.message})`);
  else {
   setConnections((a.data||[]) as Connection[]);
   const ids=(a.data||[]).map(c=>c.id);
   if(ids.length){const result=await db.from('rv_meta_assets').select('id,connection_id,asset_type,meta_asset_id,asset_name,status,is_default,extra').in('connection_id',ids).order('asset_name');
    if(result.error)setError(result.error.message);else setAssets((result.data||[]) as Asset[]);
   }else setAssets([]);
  }
  if(!b.error&&b.data?.role==='admin'&&b.data.brokerage_id){const permission=await db.rpc('is_brokerage_admin',{b:b.data.brokerage_id});if(!permission.error&&permission.data===true){setOfficeId(b.data.brokerage_id);const raw=b.data.brokerages as unknown as {name?:string}|{name?:string}[]|null;
    setOfficeName((Array.isArray(raw)?raw[0]?.name:raw?.name)||'Brokerage');}}
  if(b.error||!b.data||b.data.role!=='admin')setOfficeId(null);
  setLoading(false);
 }
 useEffect(()=>{void refresh()},[userId]);
 async function run(action:'start'|'disconnect'|'default',values:Record<string,string>){if(pilotReadOnly||!db)return;setBusy(action+(values.connection_id||''));
  try{const {data,error}=await db.functions.invoke('meta-connect',{body:{action,...values}});
   if(error)throw error;
   if(data?.error)throw Error(data.error);
   if(action==='start'){
    if(typeof data?.authorization_url!=='string'||!data.authorization_url.startsWith('https://www.facebook.com/'))throw Error('Invalid Meta authorization link');
    if(scope==='agent'){try{window.sessionStorage.setItem('realvolt:meta-return:'+userId,ads?'ads':'organic');}catch{/* callback falls back to social connections */}}
    window.location.assign(data.authorization_url);return;
   }
   notify(action==='disconnect'?'Meta connection removed':'Default account saved');await refresh();
  }catch(e){const raw=(e as Error).message||'Unknown error';setError(raw.includes('Failed to send a request')?'Meta integration is not deployed yet. We can authorize accounts during the final setup and test.':raw)}finally{setBusy('')}
 }
 async function disconnect(c:Connection){if(!confirm(`Disconnect ${c.meta_user_name||'Meta account'}? This shared Meta authorization is used by both Social Studio and Paid Advertising. Disconnecting removes access for connected Pages and ad accounts.`))return;
  await run('disconnect',{connection_id:c.id});}
 const filtered=connections.filter(c=>scope==='agent'?c.connection_scope==='agent'&&c.owner_user_id===userId:c.connection_scope==='brokerage'&&c.brokerage_id===officeId);
 const connected=filtered.filter(c=>c.connection_status==='connected');
 const needsReconnect=filtered.some(c=>c.connection_status!=='connected');
 const status=loading?'Checking…':error?'Check connection':needsReconnect?'Reconnect needed':connected.length?'Authorized':'Not connected';
 const statusStyle=loading?styles.neutral:error||needsReconnect?styles.warning:connected.length?styles.success:styles.neutral;
 if(scope==='brokerage'&&!loading&&!officeId)return <section className="panel"><h2>Brokerage administrator access required</h2><p>This area is available only through Back Office to an authorized brokerage administrator.</p>{error&&<p role="alert">{error}</p>}<button className="btn" onClick={()=>void refresh()}>Try again</button></section>;
 return <div className={styles.page} data-rv-connections="257">
  <header className={styles.pageHead}>
   <div><h1>{organic?'Social Connections':ads?'Advertising Connections':'Connections'}</h1><p>{organic?'Connect Facebook Pages and Instagram accounts for organic publishing.':ads?'Manage your advertising accounts and the identities used in your Meta ads.':'Manage the social and advertising accounts you use for marketing.'}</p></div>
   <button type="button" className={styles.secondary} onClick={()=>void refresh()} disabled={loading||!!busy}><RefreshCw size={16} className={loading?styles.spin:undefined}/> {loading?'Refreshing…':'Refresh Meta'}</button>
  </header>
  <div className={styles.scope}>
   <span className={styles.scopeIcon}>{scope==='agent'?<UserCircle2 size={21}/>:<Building2 size={21}/>}</span>
   <div><strong>{scope==='agent'?'My accounts':officeName+' — Office accounts'}</strong><p>{scope==='agent'?'Your personal marketing workspace.':'Shared brokerage marketing workspace.'} Agent and office connections are kept separate.</p></div>
   <span className={styles.scopeTag}>{scope==='agent'?'Personal':'Brokerage'}</span>
  </div>
  <section className={styles.panel} aria-labelledby="rv257-meta-title" aria-busy={loading}>
   <div className={styles.providerHead}>
    <div className={styles.providerTitle}>
     <span className={styles.providerIcon+' '+styles.metaMark}><Link2 size={25}/></span>
     <div><div className={styles.titleLine}><h2 id="rv257-meta-title">{organic?'Social publishing accounts':ads?'Meta advertising accounts':'Meta accounts'}</h2><span className={styles.status+' '+statusStyle}>{status}</span></div><p>{organic?'Facebook and Instagram publishing. Authorization is shared with your ad accounts.':ads?'Connect your ad account and choose the Page and Instagram identity for ads.':'One connection for Facebook, Instagram and Meta Ads.'}</p></div>
    </div>
    <button type="button" className={styles.primary} disabled={pilotReadOnly||!!busy||!!error||loading||(scope==='brokerage'&&!officeId)} aria-label={`Authorize ${scope==='agent'?'my':'brokerage'} Meta accounts`} onClick={()=>void run('start',{scope,...(scope==='brokerage'&&officeId?{brokerage_id:officeId}:{})})}><Link2 size={17}/>{busy==='start'?'Opening Meta…':filtered.length?'Reconnect Meta':'Connect Meta'}</button>
   </div>
   {error&&<div className={styles.alert} role="alert"><AlertTriangle size={18}/><div>{error}<p>Refresh Meta above and try again.</p></div></div>}
   {pilotReadOnly&&<p className={styles.help}>This workspace is read-only. Authorization and account changes are unavailable.</p>}
   {loading?<p role="status" className={styles.loading}>Checking your Meta accounts…</p>:filtered.length===0?<div className={styles.channelGrid}>
    {visiblePlatforms.map(({type,label,description,Icon,tone})=><div className={styles.channel} key={type}>
     <div className={styles.channelHead}><span className={styles.channelIcon+' '+styles[tone]}><Icon size={22}/></span><div><h3>{label}</h3><p>{ads&&type==='facebook_page'?'Page identity for ads':ads&&type==='instagram_account'?'Instagram identity for ads':description}</p></div></div>
     <span className={styles.status+' '+(error?styles.warning:styles.neutral)}>{error?'Check connection':'Not connected'}</span>
    </div>)}
   </div>:filtered.map(c=>{
    const active=c.connection_status==='connected';
    return <article key={c.id} className={styles.identity}>
     <div className={styles.identityHead}>
      <div className={styles.identityTitle}><span className={styles.avatar}>{(c.meta_user_name||'M').slice(0,1).toUpperCase()}</span><div><h3>{c.meta_user_name||'Meta Business account'}</h3><p>{active?'Authorized':'Reconnect required'} · {new Date(c.connected_at).toLocaleDateString()}</p></div></div>
      <button type="button" className={styles.danger} disabled={pilotReadOnly||!!busy} onClick={()=>void disconnect(c)}><Unplug size={15}/> Disconnect</button>
     </div>
     <div className={styles.channelGrid}>
      {visiblePlatforms.map(({type,label,description,Icon,tone})=>{
       const rows=assets.filter(a=>a.connection_id===c.id&&a.asset_type===type);
       const available=active?rows.filter(a=>a.status==='available'):[];
       const missingPermission=active&&available.length>0&&(!ads||type==='ad_account')&&!c.granted_scopes.includes(requiredScopes[type]);
       return <div className={styles.channel} key={type}>
        <div className={styles.channelHead}><span className={styles.channelIcon+' '+styles[tone]}><Icon size={22}/></span><div><h3>{label}</h3><p>{ads&&type==='facebook_page'?'Page identity for ads':ads&&type==='instagram_account'?'Instagram identity for ads':description}</p></div></div>
        <span className={styles.status+' '+(!active||missingPermission?styles.warning:available.length?styles.success:styles.neutral)}>{!active?'Reconnect required':missingPermission?'Permission needed':available.length?`${available.length} available`:'No access'}</span>
        <div className={styles.assetList}>
         {rows.length===0?<p className={styles.help}>No accounts authorized for this channel.</p>:rows.map(a=><div key={a.id} className={styles.asset}>
          <div className={styles.assetName}><strong>{a.asset_name||a.meta_asset_id}</strong><span>{a.meta_asset_id}</span></div>
          <div className={styles.assetControls}>
           {active&&a.status==='available'?a.is_default?<span className={styles.default}><CheckCircle2 size={14}/> Default</span>:<button type="button" className={styles.smallButton} disabled={pilotReadOnly||!!busy} onClick={()=>void run('default',{connection_id:c.id,asset_id:a.id})}>Set default</button>:<span className={styles.status+' '+styles.warning}>{active?(a.status==='restricted'?'Restricted':'Inactive'):'Reconnect'}</span>}
          </div>
         </div>)}
        </div>
        {missingPermission&&<p className={styles.help}>{type==='ad_account'?'Ad management':'Publishing'} permission requires Meta approval or reauthorization.</p>}
       </div>
      })}
     </div>
    </article>
   })}
   <div className={styles.panelFoot}>
    <p><ShieldCheck size={17}/> {organic?'Secure Meta authorization. Social Studio uses your connected publishing accounts.':'Secure Meta authorization; passwords are never shared. Connecting does not spend money.'}</p>
    {!organic&&<><a className={styles.secondary} href="https://business.facebook.com/billing_hub/" target="_blank" rel="noopener noreferrer">Billing &amp; payments <ArrowUpRight size={14}/></a><button type="button" className={styles.secondary} onClick={onOpenAds}><Megaphone size={16}/> {scope==='brokerage'?'Personal Ads Manager':'Ads Manager'} <ArrowUpRight size={14}/></button></>}
   </div>
   <details className={styles.details}><summary>Connection help & permissions</summary><div><p>{organic?'Log in as the person who manages the intended Facebook Page and Instagram profile. Use Reconnect Meta to update publishing access.':ads?'Log in as the person who manages the intended ad account and its Facebook Page and Instagram identities. Use Reconnect Meta to update access.':'Log in as the person who manages the intended Facebook Page, then select the Pages, Instagram profiles and ad accounts to authorize. Use Reconnect Meta to update access.'}</p><p>{organic?'Organic publishing requires Meta publishing permissions. During development, only approved app-role users can test.':ads?'Advertising needs Meta ad management permissions. Direct paid activation remains disabled; review and activate in Meta.':'Publishing and ad management depend on Meta permissions. During development, only approved app-role users can test. Organic posting is a pilot; paid campaign activation remains disabled in RealVolt.'}</p><p>{organic?'Choose a default publishing identity. Disconnecting removes the shared Meta authorization.':ads?'Choose default advertising identities. Disconnecting removes the shared Meta authorization.':'Choose a default account for future campaigns. Disconnect removes this RealVolt connection.'}</p></div></details>
  </section>
  {!organic&&scope==='agent'&&pilotReadOnly&&<p className={styles.help}>Google Ads authorization is not enabled in this Clerk pilot.</p>}{!organic&&scope==='agent'&&!pilotReadOnly&&<GoogleAds164 userId={userId}/>}
 </div>;
}


