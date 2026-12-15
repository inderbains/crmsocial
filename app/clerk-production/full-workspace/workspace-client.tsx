'use client';
import {SignOutButton,useSession} from '@clerk/nextjs';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {useCallback,useEffect,useState} from 'react';
import {Files,House,LogOut,Menu,X} from 'lucide-react';
import RealVoltLogo from '../../../components/rv-brand/RealVoltLogo';
import WorkspaceHome from '../../workspace-home';
import CRM from '../../crm';
import Transactions from '../../transactions';
import SignVolt from '../../signvolt';
import OpenHouseManager from '../../open-house-manager';
import PropertyPages from '../../property-pages';
import {defaultBrand,type Brand,type Draft} from '../../../lib/designs';
import {checkPilotAccess,requirePilotToken,PILOT_SUBJECT,PILOT_UUID} from '../../../lib/rv-clerk-workspace-184c';
import {workspaceFetch} from '../../../lib/rv-clerk-workspace-184d';
const modules=['CRM','Transactions','SignVolt','Open Houses','Social Studio','Property Pages','Back Office','Trust & Accounting','Email Centre','Agent Website','My DDF & Listings','Leaderboard','My profile & billing'];
const sectionMenus:Record<string,string[]>={CRM:['Overview','All Contacts','Buyers','Sellers','Pipeline','Follow-ups'],Transactions:['All transactions','Listings','Sales','Submitted','Closed Files','Archive'],SignVolt:['All requests','Drafts','Sent / in progress','Completed','Voided / declined / expired'], 'Social Studio':['Drafts','Property Pages']};
type Config={url:string;publishableKey:string};
type Connected={crm:SupabaseClient;read:SupabaseClient;brand:Brand;admin:boolean};
export default function FullWorkspace(config:Config){
 const {isLoaded,isSignedIn,session}=useSession();
 const getToken=useCallback(()=>session?.getToken()??Promise.resolve(null),[session]);
 if(!isLoaded)return <div className="auth"><p>Loading Clerk session…</p></div>;
 if(!isSignedIn||!session)return <div className="auth"><section className="panel"><h2>Sign in to RealVolt</h2><a href="/clerk-production/">Continue with Clerk</a></section></div>;
 if(session.user.id!==PILOT_SUBJECT)return <div className="auth"><section className="panel"><h2>Account not enabled for workspace pilot</h2><SignOutButton redirectUrl="/clerk-production/"><button className="btn">Sign out</button></SignOutButton></section></div>;
 return <Linked key={session.id} {...config} email={session.user.primaryEmailAddress?.emailAddress||''} sessionId={session.id} getToken={getToken}/>;
}
function Linked({url,publishableKey,sessionId,email,getToken}:Config&{sessionId:string;email:string;getToken:()=>Promise<string|null>}){
 const [connection,setConnection]=useState<Connected|null>(null),[status,setStatus]=useState('Checking workspace…'),[attempt,setAttempt]=useState(0);
 const [page,setPage]=useState('My workspace'),[section,setSection]=useState('Overview'),[message,setMessage]=useState(''),[mobile,setMobile]=useState(false);
 const notify=useCallback((text:string)=>setMessage(text),[]);
 useEffect(()=>{
  let active=true;const isActive=()=>active;
  const token=async()=>{if(!active)throw new Error('PILOT_SESSION_CLOSED');const t=await getToken();if(!active)throw new Error('PILOT_SESSION_CLOSED');return requirePilotToken(t,sessionId);};
  const make=(writes:boolean)=>createClient(url,publishableKey,{accessToken:token,global:{fetch:workspaceFetch(url,writes,isActive)}});
  const crm=make(true),read=make(false);setConnection(null);setStatus('Checking workspace…');
  void(async()=>{try{
   await checkPilotAccess(async()=>{const r=await read.rpc('rv_policy_user_uuid');if(r.error)throw new Error('IDENTITY_RPC_FAILED');return r.data;},async(table)=>{const r=await read.from(table).select('id').neq('user_id',PILOT_UUID).limit(1);if(r.error)throw new Error('CRM_PERMISSION_CHECK_FAILED');return r.data;});
   const [brand,membership]=await Promise.all([read.from('brand_kits').select('name,website,color').eq('user_id',PILOT_UUID).maybeSingle(),read.from('brokerage_members').select('brokerage_id,role').eq('user_id',PILOT_UUID).maybeSingle()]);
   if(brand.error||membership.error)throw new Error('WORKSPACE_PROFILE_CHECK_FAILED');
   let admin=false;
   if(membership.data?.role==='admin'&&membership.data.brokerage_id){const r=await read.rpc('is_brokerage_admin',{b:membership.data.brokerage_id});if(r.error)throw new Error('BROKERAGE_ROLE_CHECK_FAILED');admin=r.data===true;}
   if(active){setConnection({crm,read,brand:brand.data||defaultBrand,admin});setStatus('');}
  }catch(e){if(active)setStatus(e instanceof Error&&/^[A-Z_]+$/.test(e.message)?e.message:'WORKSPACE_CONNECTION_FAILED');}})();
  return()=>{active=false;};
 },[url,publishableKey,sessionId,getToken,attempt]);
 useEffect(()=>{if(!message)return;const t=setTimeout(()=>setMessage(''),5000);return()=>clearTimeout(t);},[message]);
 const navigate=(next:string)=>{if(next!=='My workspace'&&!modules.includes(next))return;if(!window.dispatchEvent(new Event('realvolt:before-navigate',{cancelable:true})))return;setPage(next);setSection(sectionMenus[next]?.[0]||'Overview');setMobile(false);window.scrollTo(0,0);};
 const goSection=(next:string)=>{if(!window.dispatchEvent(new Event('realvolt:before-navigate',{cancelable:true})))return;if(next==='Property Pages')navigate(next);else setSection(next);};
 const readOnly=['Transactions','SignVolt','Open Houses','Property Pages'].includes(page);
 return <>{mobile&&<button className="rv-mobile-scrim" aria-label="Close navigation" onClick={()=>setMobile(false)}/>}<aside className={mobile?'rv-sidebar-open':''}><div className="logo"><RealVoltLogo size="small"/></div><button className={'workspace workspace-button '+(page==='My workspace'?'workspace-active':'')} onClick={()=>navigate('My workspace')}><House size={17}/> My workspace</button><div className="rv-mobile-sidebar-top"><span>Navigation</span><button className="btn smallbtn" onClick={()=>setMobile(false)} aria-label="Close menu"><X size={19}/></button></div><div className="small">Applications</div><nav>{modules.map(m=><button disabled={!connection} className={page===m?'active':''} key={m} onClick={()=>navigate(m)}><span className="navicon"><Files size={16}/></span>{m}</button>)}</nav>{sectionMenus[page]&&<><div className="small">{page}</div><nav>{sectionMenus[page].map(s=><button key={s} className={s===section?'active':''} onClick={()=>goSection(s)} disabled={!connection}>{s}</button>)}</nav></>}<div className="aside-bottom"><div className="profile"><div className="avatar">RV</div><div><p style={{fontSize:11,overflowWrap:'anywhere'}}>{email}</p><SignOutButton redirectUrl="/clerk-production/"><button className="btn smallbtn"><LogOut size={12}/> Sign out</button></SignOutButton></div></div></div></aside><main><header><div className="rv-header-start"><button className="btn rv-mobile-toggle" aria-label="Open navigation" onClick={()=>setMobile(true)}><Menu size={20}/></button><div className="crumb">Workspace / <b>{page}</b></div></div><SignOutButton redirectUrl="/clerk-production/"><button className="btn">Sign out</button></SignOutButton></header><div className="notice" style={{marginBottom:20}}><strong>184D · Linked test account only.</strong> CRM writes enabled for dummy data. Other connected applications are read-only previews. Payments, sending, account changes and the normal login are not enabled in this pilot.</div>
 {!connection?<section className="panel" role="status"><h2>{status}</h2><button className="btn" onClick={()=>setAttempt(n=>n+1)}>Retry connection</button></section>:<>
 {page==='My workspace'&&<WorkspaceHome userId={PILOT_UUID} database={connection.read} pilotNavigate={navigate} onSocial={()=>navigate('Social Studio')} onDdf={()=>navigate('My DDF & Listings')} onOpenHouses={()=>navigate('Open Houses')} onModule={navigate} isBrokerageAdmin={connection.admin} notify={notify}/>}
 {page==='CRM'&&<CRM database={connection.crm} disableExternalCommunications userId={PILOT_UUID} view={section} notify={notify}/>}
 {readOnly&&<><div className="notice" style={{marginBottom:12}}>Read-only preview · original application list, with its action controls disabled. Use the sidebar to switch views.</div><div inert aria-label={`${page} read-only preview`}>
 {page==='Transactions'&&<Transactions database={connection.read} userId={PILOT_UUID} backOffice={false} view={section} notify={notify}/>}
 {page==='SignVolt'&&<SignVolt database={connection.read} userId={PILOT_UUID} view={section} notify={notify}/>}
 {page==='Open Houses'&&<OpenHouseManager database={connection.read} pilotEmail={email} userId={PILOT_UUID} brand={connection.brand} notify={notify}/>}
 {page==='Property Pages'&&<PropertyPages database={connection.read} userId={PILOT_UUID} brand={connection.brand} notify={notify}/>}
 </div></>}
 {page==='Social Studio'&&<SocialDrafts db={connection.read} onProperties={()=>navigate('Property Pages')}/>}
 {!['My workspace','CRM','Transactions','SignVolt','Open Houses','Property Pages','Social Studio'].includes(page)&&<section className="panel"><h1>{page}</h1><p>{['Back Office','Trust & Accounting'].includes(page)?(connection.admin?'Brokerage administrator verified. This pilot does not open financial or administrative actions.':'This linked test account is not a verified brokerage administrator. No brokerage data has been opened.'):'This application still requires its own Clerk integration and authorization tests.'}</p><button className="btn" onClick={()=>navigate('My workspace')}>Return to workspace</button></section>}
 </>}
 <div style={{marginTop:22}}><a href="/clerk-production/dashboard/">Return to CRM-only pilot</a></div></main>{message&&<div className="toast" role="status">{message}</div>}</>;
}
function SocialDrafts({db,onProperties}:{db:SupabaseClient;onProperties:()=>void}){
 const [rows,setRows]=useState<Array<{id:string;payload:Draft}>>([]),[status,setStatus]=useState('Loading saved drafts…');
 useEffect(()=>{let active=true;void(async()=>{const r=await db.from('social_drafts').select('id,payload').eq('user_id',PILOT_UUID).order('created_at',{ascending:false}).limit(100);if(!active)return;if(r.error)setStatus('Drafts could not be loaded.');else{setRows(r.data||[]);setStatus('');}})();return()=>{active=false;};},[db]);
 return <><div className="headrow"><div><h1>Social Studio</h1><p>Your existing saved drafts · read-only preview.</p></div><button className="btn" onClick={onProperties}>Property Pages</button></div><section className="panel">{status?<p role="status">{status}</p>:rows.length?rows.map(r=><div key={r.id} className="draftrow"><b>{r.payload?.title||'Untitled draft'}</b><p className="muted">{r.payload?.platform||'Draft'}</p></div>):<p>No saved drafts.</p>}</section></>;
}
