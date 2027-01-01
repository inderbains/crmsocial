'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import type {User} from '@supabase/supabase-js';
import {LayoutDashboard,Sparkles,CalendarDays,Files,Link2,Palette,Plus,ArrowUpRight,X,Zap,House,Menu,Building2,ShieldCheck} from 'lucide-react';
import {getSupabase} from '../lib/supabase';
import {oidcLogoutAccount,OIDC_LOGOUT_PENDING,OIDC_LOGOUT_SUBJECT,OIDC_TEST_SUBJECT,membershipLogoutSubject} from '../lib/rv-clerk-oidc-logout';
import {PILOT_ENTERED_KEY,PILOT_LOGOUT_KEY,PILOT_DUMMY_UID} from '../lib/rv-clerk-main-login-pilot';
import {defaultBrand,newDraft,newAdDraft,isAdDraft,isAdTemplate,paidCreativeTypes,draftFromProperty,photos,templates,designFormats,exportFilename,type Brand,type Draft,type DesignFormat} from '../lib/designs';
import type {PropertyData} from '../lib/properties';
import DesignCanvas from './design-canvas';
import PropertyMarketing172 from './property-marketing-172';
import MetaPublish162,{ScheduledMetaPosts} from './meta-publish-162';
import WorkspaceHome,{ModuleOverview,type ModuleName} from './workspace-home';
import LaunchExperience from './launch-experience-250';
import ProfileCompletion,{type ProfilePromptStatus} from './profile-completion-253';
import AgentLeaderboard from './agent-leaderboard';
import PropertyPages from './property-pages';
import OpenHouseManager from './open-house-manager';
import DdfHub from './ddf-hub';
import CRM from './crm';
import SignVolt from './signvolt';
import OfficeTheme from './office-theme';
import PersonalAppearance from './personal-appearance-156';
import RealVoltLogo from '../components/rv-brand/RealVoltLogo';
import WorkspaceAccountMenu from './workspace-account-menu-243';
import BackOffice from './back-office';
import AgentAccount from './agent-account';
import Transactions from './transactions';
import ListingSigningPanel from './listing-signing-271';
import ShowingInbox from './showing-inbox';
import BuyerMatching from './buyer-matching';
import LeadFunnel from './lead-funnel';
import MetaAds from './meta-ads';
import MetaConnections from './meta-connections';
import MetaLeadImport from './meta-lead-import';
import {socialLogin} from './rv-mail';
import EmailCenter from './email-center';
import RealVoltMail from './rv-mail';
import MarketingAutomation from './marketing-automation';
import CRMAutomationEngine from './crm-automation-engine';
import DealMilestones from './realvolt-deal-milestones';
import RealVoltAIStudio from './realvolt-ai-studio';
import ContentCalendar from './content-calendar';
import OfficeLeadRules from './office-lead-rules';
import OfficeMarketingDashboard from './office-marketing-dashboard';
import PostSaleFollowups from './post-sale-followups';
import type {AdType} from '../lib/marketing';
import {draftChannels} from '../lib/content-calendar';
import './workspace-layout-243.css';
import marketingUi from './marketing-ui-257.module.css';
const pages=['Overview','Design Studio','Content Calendar','Drafts','Connections','Brand Kit','Property Pages','Open Houses','My DDF & Listings','Automations','Meta Ads','Ad Creative Studio','Ad Creative Drafts','Advertising Connections','Ad Brand Kit','Email & Alerts'] as const;
type Page=typeof pages[number]|'My workspace'|'My profile & billing'|'Email Centre'|ModuleName;
const icons=[LayoutDashboard,Sparkles,CalendarDays,Files,Link2,Palette,House,CalendarDays,House,Zap,Sparkles,Link2];
export default function Workspace({finishClerkLogout,membershipPilot=false}:{finishClerkLogout?:(expectedSubject?:string)=>Promise<boolean>;membershipPilot?:boolean}={}){
 const [ready,setReady]=useState(false),[user,setUser]=useState<User|null>(null),[page,setPage]=useState<Page>('My workspace'),[drafts,setDrafts]=useState<Draft[]>([]),[brand,setBrand]=useState<Brand>(defaultBrand),[brandEdit,setBrandEdit]=useState<Brand>(defaultBrand),[editor,setEditor]=useState<Draft|null>(null),[channel,setChannel]=useState(''),[filter,setFilter]=useState('All templates'),[search,setSearch]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[authError,setAuthError]=useState(''),[recovery,setRecovery]=useState(false);
 const [signingOut,setSigningOut]=useState(false);
 const [profilePromptStatus,setProfilePromptStatus]=useState<ProfilePromptStatus>({userId:'',settled:false,sessionId:''});
 const [setupDeferred,setSetupDeferred]=useState(false);
 const handleProfilePromptStatus=useCallback((status:ProfilePromptStatus)=>setProfilePromptStatus(previous=>previous.userId===status.userId&&previous.settled===status.settled&&previous.sessionId===status.sessionId?previous:status),[]);
 const deferSetup=useCallback(()=>setSetupDeferred(true),[]);
 const signOutRunning=useRef(false);
 const [profileAgent,setProfileAgent]=useState('');
 const [isBrokerageAdmin,setIsBrokerageAdmin]=useState(false);
 const [hasBrokerage,setHasBrokerage]=useState(false);
 const [independentAgent,setIndependentAgent]=useState(false);
 const [notificationSign,setNotificationSign]=useState<string|undefined>(undefined);
 const [notificationMail,setNotificationMail]=useState<string|undefined>(undefined);
 const [notificationTask,setNotificationTask]=useState<string|undefined>(undefined);
 const clearNotificationTask=useCallback(()=>setNotificationTask(undefined),[]);
 const [notificationDeal,setNotificationDeal]=useState<string|undefined>(undefined);
 const [notificationFocus,setNotificationFocus]=useState<string|undefined>(undefined);
 useEffect(()=>{const clear=()=>setNotificationDeal(undefined);window.addEventListener('realvolt:clear-transaction-link',clear);return()=>window.removeEventListener('realvolt:clear-transaction-link',clear)},[]);
 useEffect(()=>{const listener=(event:Event)=>{
  const detail=(event as CustomEvent<{id:string;office:boolean;section?:string;focus?:string;accepted?:boolean}>).detail;
  if(!detail?.id||!hasBrokerage||(detail.office&&!isBrokerageAdmin))return;
  if(!window.dispatchEvent(new Event('realvolt:before-navigate',{cancelable:true})))return;
  const allowedSections=['Review queue','Changes requested','Approved','Closed Files'];
  setNotificationDeal(detail.id);setNotificationFocus(detail.focus);setPage(detail.office?'Back Office':'Transactions');
  setSectionView(detail.office&&detail.section&&allowedSections.includes(detail.section)?detail.section:detail.office?'Review queue':'All transactions');
  detail.accepted=true;window.scrollTo(0,0);
 };window.addEventListener('realvolt:open-transaction',listener);return()=>window.removeEventListener('realvolt:open-transaction',listener)},[isBrokerageAdmin,hasBrokerage]);
 const [mobileMenuOpen,setMobileMenuOpen]=useState(false);
 const [ownedProperties,setOwnedProperties]=useState<Array<{id:string;payload:PropertyData}>>([]);
 const [propertyLoading,setPropertyLoading]=useState(false);
 const [propertyLoadError,setPropertyLoadError]=useState('');
 useEffect(()=>{const open=(event:Event)=>{if(!isBrokerageAdmin)return;const id=(event as CustomEvent<string>).detail;if(typeof id!=='string')return;setProfileAgent(id);setPage('Back Office');setSectionView('Agents & profiles')};window.addEventListener('realvolt:agent-profile',open);return()=>window.removeEventListener('realvolt:agent-profile',open)},[isBrokerageAdmin]);
 const [sectionView,setSectionView]=useState('Overview');
 const [connectedCount,setConnectedCount]=useState<number|null>(null);
 useEffect(()=>{let live=true;setConnectedCount(null);const db=getSupabase();if(!db||!user)return;void (async()=>{const c=await db.from('rv_meta_connections').select('id').eq('owner_user_id',user.id).eq('connection_scope','agent').eq('connection_status','connected');if(!live||c.error)return;const ids=(c.data||[]).map(x=>x.id);if(!ids.length){setConnectedCount(0);return;}const a=await db.from('rv_meta_assets').select('asset_type').in('connection_id',ids).in('asset_type',['facebook_page','instagram_account']).eq('status','available');if(live&&!a.error)setConnectedCount(new Set((a.data||[]).map(x=>x.asset_type)).size);})();return()=>{live=false};},[user,page]);
 useEffect(()=>{const refresh=async()=>{const db=getSupabase();if(!db||!user)return;const {data,error}=await db.from('social_drafts').select('id,payload').eq('user_id',user.id).order('created_at');if(!error&&currentUser.current===user.id)setDrafts((data||[]).map(r=>({...r.payload,_id:r.id})))};window.addEventListener('realvolt:social-refresh',refresh);return()=>window.removeEventListener('realvolt:social-refresh',refresh)},[user?.id]);
 const currentUser=useRef<string|null>(null),generation=useRef(0),editorRef=useRef<HTMLDivElement>(null);
 const notify=useCallback((s:string)=>setMessage(s),[]);
 useEffect(()=>{if(!message)return;const id=setTimeout(()=>setMessage(''),5000);return()=>clearTimeout(id)},[message]);
 useEffect(()=>{const db=getSupabase();if(!db){setReady(true);setAuthError('Add your Supabase URL and publishable key to .env.local, then rebuild.');return}
 let mounted=true;
 const sync=async(u:User|null)=>{const n=++generation.current;currentUser.current=u?.id||null;setUser(null);setProfilePromptStatus({userId:'',settled:false,sessionId:''});setSetupDeferred(false);setPage('My workspace');setDrafts([]);setBrand(defaultBrand);setBrandEdit(defaultBrand);setEditor(null);setChannel('');setIsBrokerageAdmin(false);setHasBrokerage(false);setIndependentAgent(false);setNotificationMail(undefined);setNotificationSign(undefined);setMobileMenuOpen(false);setReady(false);if(!u){if(mounted)setReady(true);return;}
 if(membershipPilot){const admission=await db.rpc('rv189_workspace_access');if(!mounted||n!==generation.current)return;if(admission.error||admission.data!==true){const t=await db.rpc('rv205_trial_status');if(!mounted||n!==generation.current)return;currentUser.current=null;setAuthError(t.data?.state==='expired'?'Your one-month free trial has ended. Workspace access is paused; no payment has been charged. Contact RealVolt to renew.':'Workspace access requires an approved membership. Sign in with your approved account.');setReady(true);return;}}
 const [a,b,membership]=await Promise.all([db.from('social_drafts').select('id,payload').eq('user_id',u.id).order('created_at'),db.from('brand_kits').select('name,website,color').eq('user_id',u.id).maybeSingle(),db.from('brokerage_members').select('brokerage_id,role').eq('user_id',u.id).maybeSingle()]);
 let authorizedAdmin=false;
 if(!membership.error&&membership.data?.role==='admin'&&membership.data.brokerage_id){const permission=await db.rpc('is_brokerage_admin',{b:membership.data.brokerage_id});authorizedAdmin=!permission.error&&permission.data===true;}if(!mounted||n!==generation.current)return;if(a.error||b.error){currentUser.current=null;setAuthError((a.error||b.error)!.message);setReady(true);return;}setDrafts(a.data.map(r=>({...r.payload,_id:r.id})));setBrand(b.data||defaultBrand);setBrandEdit(b.data||defaultBrand);setIsBrokerageAdmin(authorizedAdmin);setHasBrokerage(!membership.error&&!!membership.data?.brokerage_id);setIndependentAgent(!membership.error&&!membership.data?.brokerage_id);setUser(u);const params=new URLSearchParams(location.search);
 if(params.has('brokerageMail')&&authorizedAdmin){setPage('Back Office');setSectionView('Brokerage Mailbox');notify(params.get('brokerageMail')==='connected'?'Brokerage mailbox connected.':'Brokerage connection failed.');}
 else if(params.has('mail')){setPage('Email Centre');notify(params.get('mail')==='failed'?'Mailbox connection failed. Try again.':'Connect or review your email account.');}
 else if(params.has('onboard'))setPage('My profile & billing');
 else if(params.has('meta')||params.has('google_ads')){const office=params.has('meta')&&params.get('meta_scope')==='brokerage'&&authorizedAdmin;setPage(office?'Back Office':'Connections');setSectionView(office?'Office Meta Accounts':'Overview');}
 setReady(true);};
 db.auth.getSession().then(({data,error})=>{if(!mounted)return;if(error){setAuthError(error.message);setReady(true)}else void sync(data.session?.user||null)});
 const {data}=db.auth.onAuthStateChange((event,session)=>{if(event==='PASSWORD_RECOVERY')setRecovery(true);if(event==='SIGNED_OUT'||(session&&session.user.id!==currentUser.current)){void sync(session?.user||null);}});return()=>{mounted=false;generation.current++;data.subscription.unsubscribe()};
 },[]);

 // Recheck trial admission for an already-open workspace, without polling legacy accounts.
 useEffect(()=>{if(!membershipPilot||!user?.id)return;const db=getSupabase();if(!db)return;const uid=user.id;let live=true,timer:ReturnType<typeof setInterval>|undefined;
  const check=async()=>{const r=await db.rpc('rv205_trial_status');if(!live||currentUser.current!==uid||r.error||!r.data)return;
   if(r.data.state==='expired'){currentUser.current=null;generation.current++;setUser(null);setDrafts([]);setEditor(null);setReady(true);setAuthError('Your one-month free trial has ended. Workspace access is paused; no payment has been charged. Contact RealVolt to renew.');return;}
   if(!timer)timer=setInterval(()=>void check(),60000);
  };
  void check();const onFocus=()=>void check();window.addEventListener('focus',onFocus);
  return()=>{live=false;if(timer)clearInterval(timer);window.removeEventListener('focus',onFocus)};
 },[membershipPilot,user?.id]);

 useEffect(()=>{if(!editor&&!channel)return;const old=document.activeElement as HTMLElement|null;const fn=(e:KeyboardEvent)=>{if(e.key==='Escape'){setEditor(null);setChannel('');}if(e.key==='Tab'){const els=Array.from(document.querySelectorAll<HTMLElement>('.modal button,.modal input,.modal textarea,.modal select')).filter(e=>!e.hasAttribute('disabled'));const first=els[0],last=els[els.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener('keydown',fn);document.querySelector<HTMLElement>('.modal button')?.focus();return()=>{document.removeEventListener('keydown',fn);old?.focus()};},[!!editor,!!channel]);
 async function authenticate(e:FormEvent<HTMLFormElement>){e.preventDefault();const action=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value');const form=new FormData(e.currentTarget),email=String(form.get('email')),password=String(form.get('password'));const db=getSupabase();if(!db){setAuthError('Supabase configuration is missing.');return}setBusy(true);setAuthError('');try{const redirect=location.origin+location.pathname;if(action==='signup'&&membershipPilot){window.location.assign('/register/');return;}if(action==='reset'){const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:redirect});if(error)throw error;setAuthError('If the account exists, a password-reset email will be sent.');}else {const r=action==='signup'?await db.auth.signUp({email,password,options:{emailRedirectTo:redirect}}):await db.auth.signInWithPassword({email,password});if(r.error)throw r.error;if(!r.data.session)setAuthError('Check your email to confirm your account, then sign in.');}}catch(err){setAuthError((err as Error).message)}finally{setBusy(false)}}
 async function saveDesignDraft(){
  const db=getSupabase();if(!db||!user||!editor||busy)return;
  const uid=user.id,ad=isAdDraft(editor),{_id,...fields}=editor;
  if(!fields.title.trim()){notify('Please enter a headline.');return;}
  const payload:Draft={...fields,purpose:ad?'ad':'organic',...(ad?{date:'',channels:[],platform:'Meta Ads',scheduleStatus:'draft'}:{})};
  setBusy(true);
  try{
   const r=_id?await db.from('social_drafts').update({payload}).eq('id',_id).eq('user_id',uid).select('id').single():await db.from('social_drafts').insert({user_id:uid,payload}).select('id').single();
   if(r.error)throw r.error;
   if(currentUser.current!==uid)return;
   const saved={...payload,_id:r.data.id};
   setDrafts(ds=>[...ds.filter(d=>d._id!==saved._id),saved]);
   setEditor(null);
   window.dispatchEvent(new Event('realvolt:social-refresh'));
   notify(ad?'Ad design saved to Ad Creative Drafts.':'Post saved to Organic Post Drafts.');
  }catch(err){if(currentUser.current===uid)notify('Could not save design: '+(err as Error).message)}finally{setBusy(false)}
 }
 async function updateCalendarDraft(next:Draft):Promise<boolean>{const db=getSupabase();if(!db||!user||!next._id||isAdDraft(next))return false;setBusy(true);try{const {_id,...payload}=next;const r=await db.from('social_drafts').update({payload}).eq('id',_id).eq('user_id',user.id).select('id').single();if(r.error)throw r.error;setDrafts(ds=>ds.map(d=>d._id===_id?{...payload,_id}:d));return true;}catch(err){notify('Calendar save failed: '+(err as Error).message);return false;}finally{setBusy(false)}}
 async function deleteDraft(d:Draft){if(!confirm('Delete this draft?'))return;const db=getSupabase();if(!db||!user)return;setBusy(true);const {error}=await db.from('social_drafts').delete().eq('id',d._id).eq('user_id',user.id);if(error)notify(error.message);else {setDrafts(ds=>ds.filter(x=>x._id!==d._id));window.dispatchEvent(new Event('realvolt:social-refresh'));}setBusy(false)}
 async function saveBrand(e:FormEvent){e.preventDefault();const db=getSupabase();if(!db||!user)return;setBusy(true);const {error}=await db.from('brand_kits').upsert({...brandEdit,user_id:user.id});if(error)notify(error.message);else{setBrand(brandEdit);notify('Brand kit saved')}setBusy(false)}
 async function loadMyPropertyPhotos(){
  if(!user)return;const db=getSupabase();if(!db)return;
  setPropertyLoading(true);setPropertyLoadError('');
  const r=await db.from('property_pages').select('id,payload').eq('user_id',user.id).order('created_at',{ascending:false}).limit(100);
  if(r.error){setPropertyLoadError('Property pages could not be loaded: '+r.error.message);setOwnedProperties([]);}
  else setOwnedProperties((r.data||[]) as Array<{id:string;payload:PropertyData}>);
  setPropertyLoading(false);
 }
 function chooseMyProperty(propertyId:string){
  const r=ownedProperties.find(p=>p.id===propertyId);
  if(!r||!editor)return;
  setEditor(draftFromProperty(editor,r.id,r.payload));
  notify('Property photo, details and agent contact added to this design. Review the information before saving.');
 }
 async function uploadDesignAsset(file:File|undefined,kind:'photo'|'agentPhoto'|'brokerageLogo'){
  if(!file||!editor)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5_000_000){notify('Choose a JPG, PNG or WebP image under 5 MB.');return;}
  try{
   const bitmap=await createImageBitmap(file);
   const edge=kind==='photo'?1500:kind==='brokerageLogo'?520:320;
   const factor=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));
   const context=canvas.getContext('2d');if(!context){bitmap.close();throw new Error('Canvas unavailable');}
   context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
   const preserveAlpha=kind==='brokerageLogo';
   const value=canvas.toDataURL(preserveAlpha?'image/png':'image/jpeg',kind==='photo'?.81:.84);
   setEditor(d=>d?kind==='photo'?{...d,photo:value,photoSource:'upload',listingId:'',photoGallery:[]}:{...d,[kind]:value}:d);
   notify(kind==='photo'?'Property photo added to this design.':'Branding photo added to this design.');
  }catch{notify('This image could not be opened. Try a different JPG or PNG.');}
 }
 function exportImage(){
  if(!editor)return;
  const c=editorRef.current?.querySelector('canvas');
  if(!c||c.dataset.ready!=='true'){notify('Add a property photo and let it finish loading before exporting.');return;}
  const authorized=editor.photoSource==='upload'||editor.photoSource==='property'||/^data:image\/(jpeg|png|webp);base64,/i.test(editor.photo);
  if(!authorized){notify('Replace the sample photo with an authorized photo before exporting your post.');return;}
  try{const a=document.createElement('a');a.download=exportFilename(editor);a.href=c.toDataURL('image/png');a.click();notify('PNG exported. Your social channels are not published automatically.');}
  catch{notify('Export failed. Try uploading a local property photo.');}
 }
 async function copyCaption(){if(!editor)return;try{await navigator.clipboard.writeText(editor.caption);notify('Caption copied.');}catch{notify('Clipboard unavailable: select and copy the caption manually.');}}
 // Keep module changes in browser history so Back stays in the signed-in workspace.
 useEffect(()=>{
  if(!ready||!user)return;
  const saved=window.history.state?.realvoltWorkspace as {userId?:string;page?:Page;section?:string}|undefined;
  const callback=new URLSearchParams(window.location.search);
  if(callback.has('mail')||callback.has('brokerageMail')){const target:Page=callback.has('brokerageMail')&&isBrokerageAdmin?'Back Office':'Email Centre';const section=target==='Back Office'?'Brokerage Mailbox':'Overview';setPage(target);setSectionView(section);callback.delete('mail');callback.delete('brokerageMail');const url=window.location.pathname+(callback.size?'?'+callback.toString():'')+window.location.hash;window.history.replaceState({...window.history.state,realvoltWorkspace:{userId:user.id,page:target,section}},'',url);}
  else if(callback.has('meta')||callback.has('google_ads')){
   const meta=callback.has('meta'),office=meta&&callback.get('meta_scope')==='brokerage'&&isBrokerageAdmin;
   const status=callback.get(meta?'meta':'google_ads');const provider=meta?'Meta':'Google Ads';
   let returnSurface='';
   if(meta){try{returnSurface=window.sessionStorage.getItem('realvolt:meta-return:'+user.id)||'';window.sessionStorage.removeItem('realvolt:meta-return:'+user.id);}catch{/* fall back to social connections */}}
   const target:Page=office?'Back Office':!meta||returnSurface==='ads'&&callback.get('meta_scope')!=='brokerage'?'Advertising Connections':'Connections',section=office?'Office Meta Accounts':'Overview';
   setPage(target);setSectionView(section);
   notify(status==='connected'?`${provider} authorization returned. Verify your available accounts below.`:`${provider} authorization did not complete. Review your connection settings.`);
   callback.delete('meta');callback.delete('meta_scope');callback.delete('google_ads');
   const hash=window.location.hash==='#_=_'?'':window.location.hash;
   const url=window.location.pathname+(callback.size?'?'+callback.toString():'')+hash;
   window.history.replaceState({...window.history.state,realvoltWorkspace:{userId:user.id,page:target,section}},'',url);
  }
  else if(saved?.userId===user.id&&saved.page){
   const permitted=!(saved.page==='Back Office'&&!isBrokerageAdmin)&&!(!hasBrokerage&&['Transactions','Leaderboard'].includes(saved.page));
   setPage(permitted?saved.page:'My workspace');
   setSectionView(permitted?saved.section||'Overview':'Overview');
  }else{
   window.history.replaceState({...window.history.state,realvoltWorkspace:{userId:user.id,page:'My workspace',section:'Overview'}},'',window.location.href);
  }
  const onPopState=(event:PopStateEvent)=>{
   const destination=event.state?.realvoltWorkspace as {userId?:string;page?:Page;section?:string}|undefined;
   if(!destination||destination.userId!==user.id||!destination.page)return;
   const permitted=!(destination.page==='Back Office'&&!isBrokerageAdmin)&&!(!hasBrokerage&&['Transactions','Leaderboard'].includes(destination.page));
   setPage(permitted?destination.page:'My workspace');
   setSectionView(permitted?destination.section||'Overview':'Overview');
   setNotificationMail(undefined);setNotificationSign(undefined);setNotificationTask(undefined);
   setProfileAgent('');setMobileMenuOpen(false);setEditor(null);setChannel('');
   window.scrollTo(0,0);
  };
  window.addEventListener('popstate',onPopState);
  return()=>window.removeEventListener('popstate',onPopState);
 },[ready,user?.id,isBrokerageAdmin,hasBrokerage]);
 const rememberNavigation=(nextPage:Page,nextSection:string)=>{
  if(!user)return;
  window.history.pushState({...window.history.state,realvoltWorkspace:{userId:user.id,page:nextPage,section:nextSection}},'',window.location.href);
 };
 const allowNavigation=()=>window.dispatchEvent(new Event('realvolt:before-navigate',{cancelable:true}));
 useEffect(()=>{
  const openCrmReminder=(event:Event)=>{
   const detail=(event as CustomEvent<{taskId:string;accepted?:boolean}>).detail;
   if(!user||!detail?.taskId||typeof detail.taskId!=='string'||!allowNavigation())return;
   rememberNavigation('CRM','Follow-ups');
   setNotificationTask(detail.taskId);setNotificationDeal(undefined);setNotificationFocus(undefined);
   setNotificationMail(undefined);setNotificationSign(undefined);setProfileAgent('');
   setPage('CRM');setSectionView('Follow-ups');setMobileMenuOpen(false);
   detail.accepted=true;window.scrollTo(0,0);
  };
  window.addEventListener('realvolt:open-crm-contact',openCrmReminder);
  window.addEventListener('realvolt:open-crm-tasks',openCrmReminder);
  return()=>{window.removeEventListener('realvolt:open-crm-contact',openCrmReminder);window.removeEventListener('realvolt:open-crm-tasks',openCrmReminder)};
 },[user?.id]);
 const navigateSection=(nextSection:string)=>{setNotificationDeal(undefined);setNotificationFocus(undefined);
  if(!allowNavigation())return;setNotificationSign(undefined);setNotificationTask(undefined);
  if(nextSection!==sectionView)rememberNavigation(page,nextSection);
  setMobileMenuOpen(false);setProfileAgent('');setSectionView(nextSection);window.scrollTo(0,0);
 };
 async function signOut(){
  if(signOutRunning.current||!allowNavigation())return;
  signOutRunning.current=true;
  setSigningOut(true);
  let pilot=false;
  try{pilot=user?.id===PILOT_DUMMY_UID&&sessionStorage.getItem(PILOT_ENTERED_KEY)==='1';}catch{/* UI marker only */}
  const testClerk=oidcLogoutAccount(user?.id,process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  const expectedSubject=testClerk?OIDC_TEST_SUBJECT:membershipPilot?membershipLogoutSubject(user):undefined;
  const productionClerk=!!expectedSubject;
  try {
  const {error}=await getSupabase()!.auth.signOut(pilot||productionClerk?{scope:'local'}:undefined);
  if(error)throw error;
  if(productionClerk){try{sessionStorage.setItem(OIDC_LOGOUT_PENDING,'1');if(expectedSubject)sessionStorage.setItem(OIDC_LOGOUT_SUBJECT,expectedSubject);}catch{/* completion page has explicit button */}if(finishClerkLogout && await finishClerkLogout(expectedSubject))return;window.location.replace('/clerk-production/sign-out/');return;}
  if(pilot){try{sessionStorage.removeItem(PILOT_ENTERED_KEY);sessionStorage.setItem(PILOT_LOGOUT_KEY,'1');}catch{/* completion page has explicit button */}window.location.assign('/logout/');return;}
  window.location.replace('/');
  } catch(e) {
   signOutRunning.current=false;setSigningOut(false);
   notify(e instanceof Error?e.message:'Sign-out could not be completed. Please retry.');
  }
 }
 const openNotificationMail=(id:string)=>{if(!user||!allowNavigation())return;rememberNavigation('Email Centre','Overview');setNotificationMail(id);setPage('Email Centre');setSectionView('Overview');setMobileMenuOpen(false);window.scrollTo(0,0);};
 const openNotificationSignVolt=(id:string,mode?:'board'):boolean=>{if(!user||!allowNavigation())return false;if(mode==='board'){if(!isBrokerageAdmin)return false;rememberNavigation('Back Office','Dashboard');setPage('Back Office');setSectionView('Dashboard');setMobileMenuOpen(false);window.scrollTo(0,0);return true}rememberNavigation('SignVolt','All requests');setNotificationSign(id);setPage('SignVolt');setSectionView('All requests');setMobileMenuOpen(false);window.scrollTo(0,0);return true};
 const navigate=(p:Page)=>{if(!hasBrokerage&&(p==='Transactions'||p==='Leaderboard'))return;setNotificationDeal(undefined);setNotificationFocus(undefined);if(p==='Back Office'&&!isBrokerageAdmin){notify('Only verified brokerage administrators can open Back Office.');return;}if(!allowNavigation())return;setNotificationMail(undefined);setNotificationSign(undefined);setNotificationTask(undefined);const nextSection=p==='Transactions'?'All transactions':p==='Back Office'?'Dashboard':p==='SignVolt'?'All requests':'Overview';if(p!==page||nextSection!==sectionView)rememberNavigation(p,nextSection);setMobileMenuOpen(false);setProfileAgent('');setPage(p);setSectionView(nextSection);window.scrollTo(0,0)};
 const designAd=(type:AdType)=>setEditor(newAdDraft(type));
 const organicDrafts=drafts.filter(d=>!isAdDraft(d)),adDrafts=drafts.filter(isAdDraft);
 const paidEditor=editor!==null&&isAdDraft(editor);
 const socialGroups=[
  {name:'Organic social',items:['Overview','Design Studio','Content Calendar','Drafts','Automations']},
  {name:'Account & brand',items:['Connections','Brand Kit','Property Pages']},
 ];
 const paidGroups=[
  {name:'Paid advertising',items:['Meta Ads','Ad Creative Studio','Ad Creative Drafts']},
  {name:'Advertising setup',items:['Advertising Connections','Ad Brand Kit']},
 ];
 const socialLabels:Record<string,string>={'Overview':'Social overview','Design Studio':'Organic Design Studio','Drafts':'Organic Post Drafts','Meta Ads':'Campaign Manager','Ad Creative Studio':'Ad Creative Studio','Ad Creative Drafts':'Ad Creative Drafts','Connections':'Social Connections','Ad Brand Kit':'Advertising Brand Kit'};

 const heading=(title:string,sub:string,button=true)=><div className="headrow"><div><h1>{title}</h1><p>{sub}</p></div>{button&&<button className="btn primary" onClick={()=>setEditor(newDraft(0))}>＋ Create a post</button>}</div>;
 const cards=(limit=99)=><div className="grid">{templates.map((t,i)=>({t,i})).filter(({t,i})=>!isAdTemplate(i)&&(filter==='All templates'||t.category===filter)&&t.name.toLowerCase().includes(search.toLowerCase())).slice(0,limit).map(({t,i})=><article className="template" key={i}><button style={{display:'block',width:'100%',padding:0,border:0,textAlign:'left',background:'white',color:'inherit'}} onClick={()=>setEditor(newDraft(i))} aria-label={'Edit '+t.name}><DesignCanvas draft={newDraft(i)} brand={brand}/><div className="info"><b>{t.name}</b><p>{t.category} · Square / Portrait / Story</p></div></button></article>)}</div>;
 const channels=()=> <div className="channel"><div className="social">f</div><div><b>Facebook &amp; Instagram</b><p className="muted">Connect your social publishing accounts securely.</p></div><button className="btn smallbtn" onClick={()=>navigate('Connections')}>Manage</button></div>;
 const backOfficeMenus=['Dashboard','Listings','Review queue','Changes requested','Approved','Closed Files','Agents & profiles','New agent setup','Plans & monthly fees','Cheque printing','Agent payments','Payroll & salaries','EFT payments','Trust & bank','Bank reconciliation','Reports','Audit & controls','Brokerage Control','Brokerage settings','Brokerage Mailbox','Smart Forms','Office Meta Accounts','Office Lead Routing','Office Marketing Dashboard'];
 const backOfficeGroups=[
  {name:'Transactions & Review',items:['Listings','Review queue','Changes requested','Approved','Closed Files']},
  {name:'Agents & Payments',items:['Agents & profiles','New agent setup','Plans & monthly fees','Agent payments','Payroll & salaries','Cheque printing','EFT payments']},
  {name:'Trust & Accounting',items:['Trust & bank','Bank reconciliation','Reports','Audit & controls']},
  {name:'Brokerage Administration',items:['Brokerage Control','Brokerage settings','Smart Forms']},
  {name:'Marketing',items:['Office Meta Accounts','Office Lead Routing','Office Marketing Dashboard']},
 ];
 // The dashboard is an application launcher. Other screens retain only their module's navigation.
 const socialPages=socialGroups.flatMap(group=>group.items),paidPages=paidGroups.flatMap(group=>group.items);
 const onHome=page==='My workspace',inMailbox=page==='Email Centre';
 const noShellSidebar=onHome||inMailbox;
 const inSocial=socialPages.includes(page),inPaidAdvertising=paidPages.includes(page);
 const navItems=onHome||inMailbox?[]:page==='CRM'?['Overview','All Contacts','Buyers','Sellers','Investors','Meta Leads','Showing requests','Buyer Matching','Lead Funnel','Post-Sale Follow-Ups','Pipeline','Follow-ups','Automations','Deal Milestones','Agentic AI']:page==='Transactions'?['All transactions','Listings','Expired listings','Terminated listings','Archive','Sales','Submitted','Commission earned to date','Commission report','Agent earnings & fees','Yearly GST report','Deductions & expenses']:page==='Back Office'&&isBrokerageAdmin?backOfficeMenus:page==='Email & Alerts'?['Email Centre','Email & Alerts']:page==='My profile & billing'?['My profile & billing','Appearance & Theme']:page==='SignVolt'?['All requests','Drafts','Sent / in progress','Completed','Voided / declined / expired']:page==='Leaderboard'?['Leaderboard']:page==='Open Houses'?['Open Houses']:page==='My DDF & Listings'?['My DDF & Listings']:inPaidAdvertising?[...paidPages]:[...socialPages];
 const appLabel=inPaidAdvertising?'Paid Advertising':inSocial?'Social Studio':page==='Email & Alerts'?'Email Centre':page;
 const pageNav=inSocial||inPaidAdvertising||page==='Email & Alerts'||page==='Open Houses'||page==='My DDF & Listings'||page==='Leaderboard';
 function openAppNav(item:string){
  // CRM "Overview"/"Automations" and SignVolt "Drafts" are sections, not Social Studio pages.
  if(pageNav)navigate(item as Page);else navigateSection(item);
 }

 if(signingOut)return <div className="auth" role="status" aria-live="polite"><RealVoltLogo size="medium"/><span className="sr-only">Signing out securely…</span></div>;
 if(!ready)return <div className="auth"><p>Opening your workspace…</p></div>;
 if(recovery)return <div className="auth"><form className="panel" onSubmit={async e=>{e.preventDefault();setBusy(true);const password=String(new FormData(e.currentTarget).get('password'));const {error}=await getSupabase()!.auth.updateUser({password});if(error)setAuthError(error.message);else{setRecovery(false);notify('Password updated')}setBusy(false)}}><h1>Choose a new password</h1><div className="field"><label htmlFor="newpass">New password</label><input id="newpass" name="password" type="password" minLength={8} required autoComplete="new-password"/></div><button className="btn primary" disabled={busy}>Save password</button><p>{authError}</p></form></div>;
 if(!user)return <div className="auth"><form className="panel" onSubmit={authenticate}><a className="logo" href="/" aria-label="RealVolt homepage" style={{textDecoration:"none",color:"inherit"}}><RealVoltLogo size="medium"/></a><h1>Your next chapter starts here.</h1><p style={{marginBottom:24}}>Sign in to your social workspace.</p><div className="actions"><button type="button" className="btn" onClick={()=>void socialLogin('google').catch(e=>setAuthError(e.message))}>Continue with Google</button><button type="button" className="btn" onClick={()=>void socialLogin('azure').catch(e=>setAuthError(e.message))}>Continue with Microsoft</button></div><div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="email"/></div><div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" minLength={8} autoComplete="current-password"/></div><div className="actions"><button className="btn primary" value="login" disabled={busy}>Sign in</button>{membershipPilot?<a className="btn" href="/register/" style={{textDecoration:'none'}}>Get Started</a>:<button className="btn" value="signup" disabled={busy}>Create account</button>}<button className="btn smallbtn" value="reset" disabled={busy}>Reset password</button></div><p className="hint" role="status">{authError}</p></form></div>;
 return <><OfficeTheme userId={user.id}/>{!noShellSidebar&&mobileMenuOpen&&<button className="rv-mobile-scrim" type="button" aria-label="Close navigation" onClick={()=>setMobileMenuOpen(false)}/>}{!noShellSidebar&&<aside data-rv-workspace-sidebar="" className={mobileMenuOpen?'rv-sidebar-open':''}><div className="rv-mobile-sidebar-top"><span>Navigation</span><button className="btn smallbtn" type="button" onClick={()=>setMobileMenuOpen(false)} aria-label="Close menu"><X size={19}/></button></div><div className="logo"><RealVoltLogo size="small"/><span style={{fontSize:10,marginLeft:7,opacity:.62,fontWeight:500}}>v1.5.3</span></div><button className="workspace workspace-button" onClick={()=>navigate('My workspace')}><House size={17}/> My workspace <ArrowUpRight size={15}/></button><div className="small">{appLabel}</div><nav>{page==='Back Office'&&isBrokerageAdmin ? <>
 <button className={sectionView==='Dashboard'?'active':''} onClick={()=>navigateSection('Dashboard')}><span className="navicon"><Files size={18}/></span>Dashboard</button>
 {backOfficeGroups.map(g=><details key={g.name} className="bo-nav-section" open={g.items.includes(sectionView)||(g.name==='Agents & Payments'&&['New agent setup','Plans & monthly fees','EFT payments'].includes(sectionView))||(g.name==='Trust & Accounting'&&sectionView==='Financial & compliance')?true:undefined}><summary>{g.name}<span aria-hidden="true">⌄</span></summary><div className="bo-nav-subitems">{g.items.map(item=><button key={item} className={sectionView===item?'active':''} onClick={()=>navigateSection(item)}>{({'Agents & profiles':'Agent Management','Agent payments':'Agent Commissions','Payroll & salaries':'Payroll & Salaries','Cheque printing':'Payment Centre','Trust & bank':'Accounting & Trust','Bank reconciliation':'Bank Reconciliation','Audit & controls':'Compliance & Audit'} as Record<string,string>)[item]||item}</button>)}</div></details>)}
 </> : inSocial||inPaidAdvertising ? <>{(inPaidAdvertising?paidGroups:socialGroups).map(group=><div key={group.name} className={marketingUi.navGroup}><div className={marketingUi.navHeading}>{group.name}</div>{group.items.map(p=><button key={p} className={page===p?'active':''} onClick={()=>openAppNav(p)}><span className="navicon"><Files size={18}/></span>{socialLabels[p]||p}</button>)}</div>)}</> : navItems.map(p=><button key={p} className={(pageNav?page===p:sectionView===p||(page==='My profile & billing'&&p==='My profile & billing'&&sectionView==='Overview'))?'active':''} onClick={()=>openAppNav(p)}><span className="navicon"><Files size={18}/></span>{p==='Email & Alerts'?'Email & Buyer Alerts':p}</button>)}</nav></aside>}
 <main data-rv-workspace-page={onHome?'home':'module'} className={'rv-app-main'+(noShellSidebar?' rv-app-main-full':'')+(onHome?' rv-workspace-launcher':'')}>
  <header className="rv-app-header">
   <div className="rv-header-start">
    {noShellSidebar?<><button className="rv-app-brand" type="button" onClick={()=>navigate('My workspace')} aria-label="My workspace"><RealVoltLogo size="small"/></button>{!onHome&&<button className="btn smallbtn rv-workspace-back" type="button" onClick={()=>navigate('My workspace')}><House size={16}/> My workspace</button>}</>:<button className="btn rv-mobile-toggle" type="button" aria-label="Open navigation" aria-expanded={mobileMenuOpen} onClick={()=>setMobileMenuOpen(true)}><Menu size={20}/></button>}
    {!onHome&&<div className="crumb">Workspace &nbsp; / &nbsp; <b>{appLabel}</b></div>}
   </div>
   <div className="rv-header-actions">
    <WorkspaceAccountMenu key={user.id} userId={user.id} name={typeof user.user_metadata?.full_name==='string'&&user.user_metadata.full_name.trim()?user.user_metadata.full_name:user.email||'Account'} isBrokerageAdmin={isBrokerageAdmin} onProfile={()=>navigate('My profile & billing')} onSignOut={signOut}/>
   </div>
  </header>
 {page==='Back Office'&&isBrokerageAdmin&&sectionView!=='Dashboard'&&<div className="actions no-print" style={{margin:'12px 0 16px'}}><button className="btn smallbtn" type="button" onClick={()=>navigateSection('Dashboard')}>← Back to Back Office dashboard</button></div>}
  {page==='My workspace'&&<WorkspaceHome key={user.id} userId={user.id} onMail={()=>navigate('Email Centre')} onSocial={()=>navigate('Overview')} onAds={()=>navigate('Meta Ads')} onDdf={()=>navigate('My DDF & Listings')} onOpenHouses={()=>navigate('Open Houses')} onModule={navigate} isBrokerageAdmin={isBrokerageAdmin} independentAgent={independentAgent} onOpenMail={openNotificationMail} onOpenSignVolt={openNotificationSignVolt} notify={notify}/>}
 {page==='Leaderboard'&&hasBrokerage&&<AgentLeaderboard userId={user.id} onBack={()=>navigate('My workspace')}/>}
 {page==='SignVolt'&&<SignVolt key={user.id} userId={user.id} initialEnvelopeId={notificationSign} view={sectionView} notify={notify}/>}
 {page==='CRM'&&sectionView==='Meta Leads'&&<MetaLeadImport userId={user.id} notify={notify}/>}
 {page==='CRM'&&sectionView==='Showing requests'&&<ShowingInbox userId={user.id} notify={notify}/>}
 {page==='CRM'&&sectionView==='Buyer Matching'&&<BuyerMatching userId={user.id} notify={notify}/>}
 {page==='CRM'&&sectionView==='Lead Funnel'&&<LeadFunnel userId={user.id}/>}
 {page==='CRM'&&sectionView==='Post-Sale Follow-Ups'&&<PostSaleFollowups userId={user.id} notify={notify}/>}
 {page==='CRM'&&sectionView==='Automations'&&<CRMAutomationEngine userId={user.id} notify={notify}/>}
 {page==='CRM'&&sectionView==='Deal Milestones'&&<DealMilestones userId={user.id} notify={notify}/>}
 {page==='CRM'&&sectionView==='Agentic AI'&&<RealVoltAIStudio userId={user.id} notify={notify}/>}
 {page==='CRM'&&!['Meta Leads','Showing requests','Buyer Matching','Lead Funnel','Post-Sale Follow-Ups','Automations','Deal Milestones','Agentic AI'].includes(sectionView)&&<CRM userId={user.id} notify={notify} view={sectionView} initialTaskId={notificationTask} onInitialTaskHandled={clearNotificationTask}/>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Listings'&&<ListingSigningPanel office registry/>}
 {(page==='Transactions'&&hasBrokerage||page==='Back Office'&&isBrokerageAdmin&&['Review queue','Changes requested','Approved','Closed Files'].includes(sectionView))&&(page==='Transactions'&&sectionView==='Agent earnings & fees'?<AgentAccount key={user.id+':financial'} userId={user.id} notify={notify} view="financial"/>:<Transactions key={page} initialDealId={notificationDeal} initialFocus={notificationFocus} userId={user.id} backOffice={page==='Back Office'} view={sectionView} notify={notify}/>)}
 {page==='Back Office'&&isBrokerageAdmin&&!['Listings','Review queue','Changes requested','Approved','Closed Files','Office DDF & Listings','Office Meta Accounts','Office Lead Routing','Office Marketing Dashboard','Brokerage Control','Brokerage Mailbox'].includes(sectionView)&&<BackOffice initialAgentUserId={profileAgent} userId={user.id} view={sectionView} notify={notify} onNavigate={navigateSection}/>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Brokerage Control'&&<><div className="headrow"><div><h1>Brokerage Control</h1><p>Office-only connections, lead routing and brokerage settings.</p></div><span className="badge"><ShieldCheck size={14}/> Verified brokerage admin</span></div><div className="rv-template-grid">{([['Office Meta Accounts','Facebook Pages, Instagram and Meta Ad Accounts for brokerage-owned campaigns'],['Office Lead Routing','Rules for distributing brokerage lead campaigns'],['Office Marketing Dashboard','Office-wide marketing and campaign activity'],['Brokerage settings','Office information and brokerage appearance']] as const).map(([label,description])=><button key={label} className="rv-template-card rv-control-card" onClick={()=>setSectionView(label)}><Building2 size={23}/><b>{label}</b><p>{description}</p><span>Open →</span></button>)}</div></>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Office Meta Accounts'&&<MetaConnections initialScope="brokerage" userId={user.id} notify={notify} onOpenAds={()=>navigate('Meta Ads')}/>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Office Lead Routing'&&<OfficeLeadRules userId={user.id} notify={notify}/>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Office Marketing Dashboard'&&<OfficeMarketingDashboard userId={user.id}/>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Office DDF & Listings'&&<DdfHub surface="office" userId={user.id} brand={brand} notify={notify} onPropertyPages={()=>navigate('Property Pages')}/>}
 {page==='Back Office'&&isBrokerageAdmin&&sectionView==='Brokerage Mailbox'&&<RealVoltMail key={user.id+':office-mail'} notify={notify} isBrokerageAdmin={isBrokerageAdmin}/>}
 {page==='Email Centre'&&<><div className="headrow"><div><h1>RealVolt Mail</h1><p>Inbox, Sent, Drafts and email correspondence.</p></div></div><RealVoltMail key={user.id+':'+(notificationMail||'inbox')} onOpenAlerts={()=>navigate('Email & Alerts')} notify={notify} hideBrokerageSettings={independentAgent} isBrokerageAdmin={isBrokerageAdmin} initialMessageId={isBrokerageAdmin?undefined:notificationMail} initialOfficeMessageId={isBrokerageAdmin?notificationMail:undefined}/></>}
 {page==='My profile & billing'&&(sectionView==='Appearance & Theme'?<PersonalAppearance key={user.id} userId={user.id} notify={notify}/>:<AgentAccount key={user.id+':profile'} userId={user.id} notify={notify} view={hasBrokerage?'profile':'all'}/>)}
 {page==='Automations'&&<MarketingAutomation userId={user.id} notify={notify}/>}
 {page==='Email & Alerts'&&<EmailCenter userId={user.id} notify={notify} onOpenMail={()=>navigate('Email Centre')}/>}
 {page==='Meta Ads'&&<MetaAds userId={user.id} notify={notify} onDesign={designAd} onCreativeStudio={()=>navigate('Ad Creative Studio')} brand={brand}/>}
 {page==='Property Pages'&&<PropertyPages userId={user.id} brand={brand} notify={notify}/>}
 {page==='Open Houses'&&<OpenHouseManager userId={user.id} brand={brand} notify={notify} onOpenProfile={()=>navigate('My profile & billing')}/>}
 {page==='My DDF & Listings'&&<DdfHub surface="agent" userId={user.id} brand={brand} notify={notify} onPropertyPages={()=>navigate('Property Pages')}/>}
 {page==='Overview'&&<>{heading('Good things start with a post.','Create, plan and publish organic Facebook and Instagram posts.')}<section className="hero"><div className="herocopy"><div className="eyebrow">YOUR CREATIVE ADVANTAGE</div><h2>Look the part.<br/>Make your next move.</h2><p>Beautiful real estate content, without the blank canvas. Pick a template and make it yours.</p><button className="btn dark" onClick={()=>navigate('Design Studio')}>Browse organic templates ↗</button></div><div className="heroart"><div className="mini"><img src={photos[0]} alt="Modern home"/><strong>Just listed.<br/>Just right.</strong><span>YOUR NEXT CHAPTER</span></div><div className="mini"><strong>A place<br/>to belong.</strong><img src={photos[1]} alt="Living room"/></div></div></section><div className="stats">{[[connectedCount===null?'—':`${connectedCount} / 2`,'Connected social channels'],[organicDrafts.filter(d=>!d.date).length,'Drafts in progress'],[organicDrafts.filter(d=>d.date).length,'Planned posts']].map(([n,l])=><div className="stat" key={l}><div className="icon">◈</div><div><strong>{n}</strong><p>{l}</p></div></div>)}</div><div className="sectionhead"><div><h2>A head start for your next post</h2><p className="muted">Thoughtfully designed. Ready to make your own.</p></div><button className="btn smallbtn" onClick={()=>navigate('Design Studio')}>All templates ↗</button></div>{cards(4)}<div className="lower"><section className="panel"><div className="sectionhead"><h2>Up next</h2><button className="btn smallbtn" onClick={()=>navigate('Content Calendar')}>View calendar</button></div>{organicDrafts.filter(d=>d.date).slice(0,3).map(d=><div className="draftrow" key={d._id}><div><b>{d.title}</b><p>{d.date.replace('T',' ')} · Planned</p></div><button className="btn smallbtn" onClick={()=>setEditor({...d})}>Edit</button></div>)}{!organicDrafts.some(d=>d.date)&&<div className="empty"><h3>A little planning goes a long way.</h3><p>Create a post and give it a date.</p><button className="btn" onClick={()=>setEditor(newDraft(0))}>Plan your first post</button></div>}</section><section className="panel"><h2>Bring your channels together</h2>{channels()}</section></div></>}
 {page==='Design Studio'&&<>{heading('Organic Design Studio','Design unpaid Facebook and Instagram posts.')}<div className="sectionhead"><span className="badge">{templates.filter((_,i)=>!isAdTemplate(i)).length} CURATED TEMPLATES</span><input className="search" aria-label="Search templates" placeholder="Search templates…" value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="tabs">{['All templates','Just listed','Open house','Just sold','Market update','Education','Price reduction','Seller leads','Buyer leads','Coming soon','Client testimonials','Personal branding','Holiday greetings'].map(f=><button className={'tab '+(filter===f?'selected':'')} key={f} onClick={()=>setFilter(f)}>{f}</button>)}</div>{cards()}</>}
 {page==='Drafts'&&<>{heading('Organic Post Drafts','Saved social posts for Facebook and Instagram.')}<section className="panel">{!organicDrafts.length&&<div className="empty"><h3>Your ideas start here.</h3><p>Choose a template and save your first draft.</p></div>}{organicDrafts.map(d=><div className="draftrow" key={d._id}><div><b>{d.title}</b><p className="muted">{d.platform} · {d.date?'Planned '+d.date.replace('T',' '):'Draft'}</p></div><div className="actions"><button className="btn smallbtn" onClick={()=>setEditor({...d})}>Edit</button><button disabled={busy} className="btn smallbtn" onClick={()=>deleteDraft(d)}>Delete</button></div></div>)}</section></>}
 {page==='Ad Creative Studio'&&<div className={marketingUi.paidStudio}>
 <div className="headrow"><div><h1>Ad Creative Studio</h1><p>Design graphics and copy for Meta advertising campaigns.</p></div><button className="btn" onClick={()=>navigate('Ad Creative Drafts')}>View ad drafts ({adDrafts.length})</button></div>
 <div className={marketingUi.intro}><div><h2>Choose your campaign type</h2><p>Each design is made for a specific advertising goal. Save the graphic, then attach it to a campaign in Campaign Manager.</p></div><button className="btn" onClick={()=>navigate('Meta Ads')}>Campaign Manager <ArrowUpRight size={16}/></button></div>
 <div className={marketingUi.adGrid}>{paidCreativeTypes.map(type=>{const draft=newAdDraft(type);return <article key={type} className={marketingUi.adCard}><button className={marketingUi.adArtwork} aria-label={'Design '+type+' ad'} onClick={()=>designAd(type)}><DesignCanvas draft={draft} brand={brand}/></button><div className={marketingUi.adCardBody}><div><h3>{type}</h3><p>{templates[draft.template].name}</p></div><button className="btn primary smallbtn" onClick={()=>designAd(type)}>Design ad</button></div></article>})}</div>
 </div>}
 {page==='Ad Creative Drafts'&&<><div className="headrow"><div><h1>Ad Creative Drafts</h1><p>Saved paid-ad designs, separate from organic posts. Nothing is published or charged.</p></div><button className="btn primary" onClick={()=>navigate('Ad Creative Studio')}>＋ Create ad design</button></div><section className="panel">{!adDrafts.length&&<div className="empty"><h3>No ad designs yet</h3><p>Choose an ad template to create your first creative.</p><button className="btn" onClick={()=>navigate('Ad Creative Studio')}>Browse ad templates</button></div>}{adDrafts.map(d=><div className="draftrow" key={d._id}><div><b>{d.title}</b><p className="muted">{templates[d.template]?.name||'Ad design'} · {d.photoSource==='sample'?'Sample preview':'Saved creative'}</p></div><div className="actions"><button className="btn smallbtn" onClick={()=>setEditor({...d})}>Edit ad design</button><button className="btn smallbtn" disabled={busy} onClick={()=>deleteDraft(d)}>Delete</button></div></div>)}</section></>}
 {page==='Connections'&&<MetaConnections key={user.id+':organic'} surface="organic" userId={user.id} notify={notify} onOpenAds={()=>navigate('Meta Ads')}/>}
 {page==='Advertising Connections'&&<MetaConnections key={user.id+':ads'} surface="ads" userId={user.id} notify={notify} onOpenAds={()=>navigate('Meta Ads')}/>}
 {(page==='Brand Kit'||page==='Ad Brand Kit')&&<>{page==='Ad Brand Kit'?heading('Advertising Brand Kit','Set the branding used in your ad creatives. Your personal brand kit is shared with your organic designs.',false):heading('Make every post feel like you.','Your identity, consistently applied across templates.',false)}<form className="panel" style={{maxWidth:650}} onSubmit={saveBrand}><div className="field"><label htmlFor="bn">Brand or agent name</label><input id="bn" required maxLength={60} value={brandEdit.name} onChange={e=>setBrandEdit({...brandEdit,name:e.target.value})}/></div><div className="field"><label htmlFor="bw">Website</label><input id="bw" maxLength={80} value={brandEdit.website} onChange={e=>setBrandEdit({...brandEdit,website:e.target.value})}/></div><div className="field"><label htmlFor="bc">Brand colour</label><input id="bc" type="color" style={{height:45}} value={brandEdit.color} onChange={e=>setBrandEdit({...brandEdit,color:e.target.value})}/></div><button className="btn primary" disabled={busy}>Save brand kit</button></form></>}
 {page==='Content Calendar'&&<><ContentCalendar drafts={organicDrafts} busy={busy} notify={notify} onCreate={()=>setEditor(newDraft(0))} onEdit={setEditor} onSave={updateCalendarDraft}/><ScheduledMetaPosts userId={user.id}/></>}
  <div className="rv-workspace-footer-slot no-print"><LaunchExperience key={user.id} userId={user.id} autoPrompt={onHome} refreshKey={page} profileSettled={profilePromptStatus.userId===user.id&&profilePromptStatus.settled} sessionId={profilePromptStatus.userId===user.id?profilePromptStatus.sessionId:''} deferredThisMount={setupDeferred} onDeferSetup={deferSetup} independentAgent={independentAgent} isBrokerageAdmin={isBrokerageAdmin} onProfile={()=>navigate('My profile & billing')} onCrm={()=>navigate('CRM')} onTransactions={()=>navigate('Transactions')} onBackOffice={()=>navigate('Back Office')} notify={notify}/></div>
 </main>
 <ProfileCompletion key={user.id} userId={user.id} onPromptStatus={handleProfilePromptStatus} displayName={typeof user.user_metadata?.full_name==='string'?user.user_metadata.full_name:''} notify={notify}/>
 {editor&&<div className="modalback"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="editor-title"><div className="modalhead"><div><h2 id="editor-title">{paidEditor?'Edit ad creative':'Edit organic post'}</h2><p className="muted">{templates[editor.template]?.name||'Custom design'} · {designFormats[editor.format||'square'].label}</p></div><button className="btn smallbtn" disabled={busy} aria-label="Close editor" onClick={()=>setEditor(null)}><X size={18}/></button></div><div className="editor"><div ref={editorRef} className="rv-editor-artboard"><DesignCanvas draft={editor} brand={brand} onError={notify}/><div className="rv-editor-artboard-caption">Preview · {designFormats[editor.format||'square'].label}</div></div><form onSubmit={e=>e.preventDefault()} className="rv-editor-controls"><div className="rv-editor-control-grid"><div className="field"><label htmlFor="design-template">Template style</label><select id="design-template" value={editor.template} onChange={e=>setEditor({...editor,template:Number(e.target.value)})}>{templates.map((t,i)=>({t,i})).filter(({i})=>i===editor.template||isAdTemplate(i)===paidEditor).map(({t,i})=><option key={i} value={i}>{t.name}</option>)}</select></div><div className="field"><label htmlFor="design-format">{paidEditor?'Ad size':'Post size'}</label><select id="design-format" value={editor.format||'square'} onChange={e=>setEditor({...editor,format:e.target.value as DesignFormat})}>{Object.entries(designFormats).map(([key,item])=><option key={key} value={key}>{paidEditor?item.label.replace('post','ad').replace('Story / Reel cover','Vertical ad'):item.label}</option>)}</select></div></div><div className="field"><label htmlFor="title">Headline</label><input id="title" required maxLength={85} value={editor.title} onChange={e=>setEditor({...editor,title:e.target.value})}/></div><div className="rv-editor-control-grid"><div className="field"><label htmlFor="design-cta">Call to action</label><input id="design-cta" maxLength={45} placeholder="BOOK A SHOWING" value={editor.callToAction||''} onChange={e=>setEditor({...editor,callToAction:e.target.value})}/></div><div className="field"><label htmlFor="design-color">Accent colour</label><input id="design-color" type="color" className="rv-design-color-input" value={editor.accentColor||brand.color} onChange={e=>setEditor({...editor,accentColor:e.target.value})}/></div></div><div className="field"><label htmlFor="property-source">Property photo & details</label><div className="actions" style={{marginBottom:8}}><button type="button" className="btn smallbtn" disabled={propertyLoading} onClick={()=>void loadMyPropertyPhotos()}>{propertyLoading?'Loading property pages…':'Load my property pages'}</button></div><select id="property-source" value={editor.listingId||''} onChange={e=>chooseMyProperty(e.target.value)}><option value="">Choose one of my property pages (optional)</option>{ownedProperties.map(p=><option key={p.id} value={p.id}>{[p.payload.address,p.payload.city].filter(Boolean).join(', ')||'Untitled property'}</option>)}</select>{propertyLoadError&&<p className="hint" role="alert">{propertyLoadError}</p>}{editor.photoGallery?.length? <div className="rv-photo-picker" aria-label="Choose listing photo">{editor.photoGallery.slice(0,12).map((photo,i)=><button key={i} type="button" className={photo===editor.photo?'rv-selected-photo':''} onClick={()=>setEditor({...editor,photo,photoSource:'property'})} aria-label={'Use property photo '+(i+1)}><img src={photo} alt={'Property '+(i+1)}/></button>)}</div>:null}<p className="hint">Select your own saved property photos. DDF data and images will be added after approval.</p></div><div className="field"><label htmlFor="photo">Or upload an authorized property photo</label><input id="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>uploadDesignAsset(e.target.files?.[0],'photo')}/><p className="hint">Template gallery photos are previews only, not for use in your listing advertisements.</p></div><div className="rv-social-property-grid">{([['listingAddress','Property address'],['listingPrice','Listing price'],['beds','Bedrooms'],['baths','Bathrooms'],['propertyArea','Area (sq ft)'],['agentName','Agent name'],['agentPhone','Agent phone'],['agentEmail','Agent email'],['brokerageName','Brokerage']] as const).map(([key,label])=><div className="field" key={key}><label htmlFor={'social-'+key}>{label}</label><input id={'social-'+key} maxLength={140} value={editor[key]||''} onChange={e=>setEditor(d=>d?{...d,[key]:e.target.value}:d)}/></div>)}</div><div className="rv-editor-control-grid"><div className="field"><label htmlFor="agent-photo">Agent headshot (optional)</label><input id="agent-photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>uploadDesignAsset(e.target.files?.[0],'agentPhoto')}/>{editor.agentPhoto&&<button className="btn smallbtn" type="button" onClick={()=>setEditor({...editor,agentPhoto:''})}>Remove headshot</button>}</div><div className="field"><label htmlFor="brokerage-logo">Brokerage logo (optional)</label><input id="brokerage-logo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>uploadDesignAsset(e.target.files?.[0],'brokerageLogo')}/>{editor.brokerageLogo&&<button className="btn smallbtn" type="button" onClick={()=>setEditor({...editor,brokerageLogo:''})}>Remove logo</button>}</div></div><div className="rv-design-toggles"><label><input type="checkbox" checked={editor.showPrice!==false} onChange={e=>setEditor({...editor,showPrice:e.target.checked})}/> Show listing price</label><label><input type="checkbox" checked={editor.showAgent!==false} onChange={e=>setEditor({...editor,showAgent:e.target.checked})}/> Show agent contact strip</label></div><div className="field"><label htmlFor="caption">{paidEditor?'Primary ad text':'Caption & hashtags'}</label><textarea id="caption" maxLength={3000} value={editor.caption} onChange={e=>setEditor({...editor,caption:e.target.value})}/></div><div className="actions"><button className="btn" type="button" onClick={exportImage}>Download PNG</button><button className="btn" type="button" onClick={()=>void copyCaption()}>{paidEditor?'Copy ad text':'Copy caption'}</button></div><div className={marketingUi.editorSave}><button className="btn primary" type="button" disabled={busy||!editor.title.trim()} onClick={()=>void saveDesignDraft()}>{busy?'Saving…':paidEditor?'Save ad creative':'Save post draft'}</button><span>{paidEditor?'Saved in Ad Creative Drafts. No ad is launched.':'Saved in Organic Post Drafts. Plan or publish separately.'}</span></div>{!paidEditor&&<><PropertyMarketing172 key={editor.listingId||editor._id||"manual"} draft={editor} onApply={setEditor}/><MetaPublish162 key={user.id+":"+editor.template+":"+editor.title} userId={user.id} draft={editor} artboard={editorRef}/></>}</form></div></section></div>}
 {message&&<div className="status" role="status">{message}</div>}</>;
}




