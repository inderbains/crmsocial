'use client';
import {useCallback,useEffect,useRef,useState,type FormEvent} from 'react';
import type {SupabaseClient,RealtimeChannel} from '@supabase/supabase-js';
import {getSupabase} from '../lib/supabase';
import {claimDashboardPanel} from '../lib/rv253-dashboard-owner';
import {brokerageDay} from '../lib/listing-status';
import {partitionDealReminders,reminderKey,type DealReminder} from '../lib/rv250-deal-reminders';
import SmartInbox037,{type InboxTab,type InboxItem} from './SmartInbox037';
import styles from './SmartInbox037.module.css';
import {listingTurnToken,goToListingTurn} from './listing-signing-271';

type Entry={id:string;title:string;event_date:string;notes:string;completed:boolean};
type TxDate={id:string;address:string;kind:string;display_status:string;next_date:string|null};
type Notice={id:number;deal_id:string;message:string;created_at:string;read_at:string|null};
type NoticeDeal={id:string;address:string;kind:string;rv_stage:string|null;review_status:string};
type Task={id:string;contact_id:string|null;title:string;due_date:string|null;completed:boolean};
type SignNotice={id:number;envelope_id:string;event_type:'opened'|'signed'|'completed'|'ready'|'board';title:string;signer_name:string|null;created_at:string};
type MailNotice={id:string;sender:string;subject:string;received_at:string};
type DashboardPrefs={motivation_quote:string;monthly_sales_goal:number};
const DEFAULT_QUOTE='Consistency creates results.';
const validGoal=(n:number)=>Number.isInteger(n)&&n>=1&&n<=10000;

const dateLabel=(day:string)=>new Date(day+'T12:00:00Z').toLocaleDateString('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
const timeLabel=(stamp:string)=>new Date(stamp).toLocaleDateString('en-CA',{month:'short',day:'numeric',timeZone:'America/Vancouver'});
const nextDateTitle=(x:TxDate)=>x.kind==='Listing'?'Listing expiry':x.display_status==='Accepted offer'?'Subject removal':x.display_status==='Completed'?'Possession':'Completion';
export default function PersonalDates({userId,notify,brokerageHome=false,brokerageId,database,pilotPrivateActions=false,independentAgent=false,onOpenMail,onOpenSignVolt}:{independentAgent?:boolean;onOpenMail?:(id:string)=>void;onOpenSignVolt?:(id:string,mode?:'board')=>boolean;pilotPrivateActions?:boolean;database?:SupabaseClient;userId:string;notify:(s:string)=>void;brokerageHome?:boolean;brokerageId?:string|null}){

 const db=database??getSupabase()!;
 const panelRef=useRef<HTMLElement>(null),panelRelease=useRef<(()=>void)|undefined>(undefined),loadSequence=useRef(0);
 const isPanelActive=useCallback(()=>Boolean(panelRef.current?.hasAttribute('data-rv-dashboard-active')),[]);
 // Claim the actual DOM node whenever React attaches or replaces the ref.
 const attachPanel=useCallback((root:HTMLElement|null)=>{
  panelRelease.current?.();panelRelease.current=undefined;panelRef.current=root;
  if(root)panelRelease.current=claimDashboardPanel(root);
 },[]);
 const [entries,setEntries]=useState<Entry[]>([]),[dates,setDates]=useState<TxDate[]>([]),[notices,setNotices]=useState<Notice[]>([]);
 const [dealReminders,setDealReminders]=useState<DealReminder[]>([]),[dealReminderError,setDealReminderError]=useState('');
 const [signNotices,setSignNotices]=useState<SignNotice[]>([]),[unreadSignCount,setUnreadSignCount]=useState(0);
 const [mailNotices,setMailNotices]=useState<MailNotice[]>([]),[unreadMailCount,setUnreadMailCount]=useState(0);
 const [noticeDeals,setNoticeDeals]=useState<Record<string,NoticeDeal>>({});
 const [tasks,setTasks]=useState<Task[]>([]);
 const [editing,setEditing]=useState<(Omit<Entry,'id'>&{id?:string})|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[today,setToday]=useState(brokerageDay());
 useEffect(()=>{
  if(!editing)return;
  const closeOnEscape=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!busy)setEditing(null)};
  window.addEventListener('keydown',closeOnEscape);
  return()=>window.removeEventListener('keydown',closeOnEscape);
 },[Boolean(editing),busy]);
 const [quote,setQuote]=useState(''),[quoteDraft,setQuoteDraft]=useState(''),[quoteEditing,setQuoteEditing]=useState(false);
 const [goal,setGoal]=useState(5),[goalDraft,setGoalDraft]=useState('5'),[goalEditing,setGoalEditing]=useState(false);
 const [salesCount,setSalesCount]=useState(0),[settingsBusy,setSettingsBusy]=useState(false),[settingsError,setSettingsError]=useState(''),[salesError,setSalesError]=useState('');
 const prefTable=brokerageHome?'rv_brokerage_dashboard_preferences':'rv_agent_dashboard_preferences';
 const prefKey=brokerageHome?'brokerage_id':'user_id';
 const prefOwner=brokerageHome?brokerageId:userId;
 useEffect(()=>{
  let active=true;
  setQuote('');setGoal(5);setGoalDraft('5');setQuoteEditing(false);setGoalEditing(false);setSettingsError('');
  if(!prefOwner)return()=>{active=false};
  void (async()=>{
   const r=await db.from(prefTable).select('motivation_quote,monthly_sales_goal').eq(prefKey,prefOwner).maybeSingle();
   if(!active)return;
   if(r.error){setSettingsError('Dashboard settings unavailable. Install SQL 045 first.');return;}
   const prefs=r.data as DashboardPrefs|null;
   if(prefs){setQuote(prefs.motivation_quote||'');setQuoteDraft(prefs.motivation_quote||'');setGoal(validGoal(prefs.monthly_sales_goal)?prefs.monthly_sales_goal:5);setGoalDraft(String(validGoal(prefs.monthly_sales_goal)?prefs.monthly_sales_goal:5))}
  })();
  return()=>{active=false};
 },[db,prefTable,prefKey,prefOwner]);
 useEffect(()=>{
  let active=true;
  const monthStart=today.slice(0,7)+'-01';
  if(brokerageHome&&!brokerageId){setSalesCount(0);return()=>{active=false};}
  async function refreshSales(){
   if(!isPanelActive())return;
   if(brokerageHome){
    const r=await db.rpc('rv_brokerage_sales_leaderboard',{p_period:'month',p_sort:'sales'});
    if(!active||!isPanelActive())return;
    if(r.error){setSalesError('Office sales unavailable. Check your leaderboard setup.');return;}
    const rows=Array.isArray(r.data)?r.data:[];
    setSalesCount(rows.reduce((acc:number,row:{sales_count?:number|string})=>acc+Math.max(0,Number(row.sales_count)||0),0));
   }else{
    const r=await db.from('deal_files').select('id',{count:'exact',head:true})
     .eq('user_id',userId).eq('kind','Sale').in('rv_stage',['Sold','Completed','Archived'])
     .gte('rv_firm_date',monthStart).lte('rv_firm_date',today).gt('sale_price',0);
    if(!active||!isPanelActive())return;
    if(r.error){setSalesError('Firm sales unavailable. Check transaction setup.');return;}
    setSalesCount(r.count||0);
   }
   setSalesError('');
  }
  void refreshSales();
  const timer=setInterval(()=>void refreshSales(),15000);
  const focus=()=>void refreshSales();window.addEventListener('focus',focus);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',focus)};
 },[db,brokerageHome,brokerageId,userId,today,isPanelActive]);
 async function savePref(kind:'quote'|'goal',e:FormEvent){
  e.preventDefault();
  if(pilotPrivateActions&&brokerageHome){notify("Brokerage-wide preferences remain read-only in this pilot.");return;}
  if(!prefOwner){notify('Brokerage membership is still loading.');return;}
  const newGoal=kind==='goal'?Number(goalDraft):goal;
  if(!validGoal(newGoal)){notify('Enter a monthly goal from 1 to 10,000.');return;}
  const newQuote=(kind==='quote'?quoteDraft:quote).trim().slice(0,240);
  setSettingsBusy(true);
  const result=await db.from(prefTable).upsert({[prefKey]:prefOwner,motivation_quote:newQuote,monthly_sales_goal:newGoal,updated_at:new Date().toISOString()},{onConflict:prefKey});
  setSettingsBusy(false);
  if(result.error){setSettingsError(result.error.message);notify('Could not save dashboard settings.');return;}
  setQuote(newQuote);setGoal(newGoal);setQuoteEditing(false);setGoalEditing(false);setSettingsError('');
  notify(kind==='quote'?'Quote saved':'Monthly sales goal saved');
 }

 const load=useCallback(async()=>{
  if(!isPanelActive())return;const sequence=++loadSequence.current;
  // Home is an inbox and calendar, not a duplicate transaction filing system.
  // Agents see their own dates; brokerage admins see their brokerage's dates.
  const txDateQuery=db.from('rv_tx_summary').select('id,address,kind,display_status,next_date')
    .not('next_date','is',null).neq('review_status','Draft').order('next_date').limit(80);
  const [p,t,n,task,milestones]=await Promise.all([
   db.from('agent_personal_dates').select('id,title,event_date,notes,completed').eq('user_id',userId).order('event_date').limit(100),
   brokerageHome&&brokerageId?txDateQuery.eq('brokerage_id',brokerageId):txDateQuery.eq('user_id',userId),
   db.from('rv_transaction_notifications').select('id,deal_id,message,created_at,read_at')
    .eq('recipient_id',userId).is('read_at',null).order('created_at',{ascending:false}).limit(100),
   db.from('crm_tasks').select('id,contact_id,title,due_date,completed').eq('user_id',userId)
    .eq('completed',false).not('due_date','is',null).order('due_date').limit(80),
   independentAgent||database?Promise.resolve({data:[],error:null}):db.rpc('rv250_deal_reminders'),
  ]);
  if(sequence!==loadSequence.current||!isPanelActive())return;
  if(p.error)setError('Personal reminders unavailable. Check your workspace setup.');
  else {setEntries((p.data||[]) as Entry[]);setError('')}
  if(!t.error)setDates((t.data||[]) as TxDate[]);
  if(!task.error)setTasks((task.data||[]) as Task[]);
  if(milestones.error){setDealReminders([]);setDealReminderError('Automatic deal reminders unavailable.');}else{setDealReminders((milestones.data||[]) as DealReminder[]);setDealReminderError('')}
  if(!n.error){
   const rows=(n.data||[]) as Notice[];
   setNotices(rows);
   const ids=[...new Set(rows.map(x=>x.deal_id))];
   if(ids.length){
    const a=await db.from('deal_files').select('id,address,kind,rv_stage,review_status').in('id',ids);
    if(sequence===loadSequence.current&&isPanelActive()&&!a.error)setNoticeDeals(Object.fromEntries(((a.data||[]) as NoticeDeal[]).map(x=>[x.id,x])));
   }else setNoticeDeals({});
  }
 },[db,userId,brokerageHome,brokerageId,independentAgent,database,isPanelActive]);
 useEffect(()=>{
  let live=true,refreshing=false;
  const refresh=()=>{if(!live||refreshing)return;refreshing=true;void load().catch(()=>{/* Keep the next scheduled refresh available. */}).finally(()=>{refreshing=false})};
  refresh();const tick=setInterval(()=>{setToday(brokerageDay());refresh()},15000);
  window.addEventListener('focus',refresh);
  // A topic belongs to this effect instance, not the user for the lifetime of the app.
  // Supabase may retain the previous channel until its asynchronous leave completes.
  // Reusing the user-only topic during a remount or brokerage-id update can throw in .on().
  let subscription:RealtimeChannel|null=null;
  const release=()=>{if(subscription){const channel=subscription;subscription=null;void db.removeChannel(channel).catch(()=>{/* polling remains available */})}};
  if(!database&&isPanelActive()){
   try{
    subscription=db.channel(`rv037-agent-notices-${userId}-${crypto.randomUUID()}`);
    subscription.on('postgres_changes',{event:'*',schema:'public',table:'rv_transaction_notifications',filter:`recipient_id=eq.${userId}`},refresh).subscribe();
   }catch{release();/* Realtime is optional; keep the current focus and interval refresh. */}
  }
  return()=>{live=false;clearInterval(tick);window.removeEventListener('focus',refresh);release()};
 },[db,load,userId,database]);
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn();await load()}catch(e){notify((e as Error).message)}finally{setBusy(false)}}
 async function save(e:FormEvent){e.preventDefault();if(!editing)return;await run(async()=>{const {id,...values}=editing;const payload={...values,title:values.title.trim()};const r=id?await db.from('agent_personal_dates').update(payload).eq('id',id).eq('user_id',userId):await db.from('agent_personal_dates').insert({...payload,user_id:userId});if(r.error)throw r.error;setEditing(null);notify('Reminder saved')})}
 // Reuse the current dashboard polling cadence and preserve private mailbox ownership.
 const mailEnabled=!database&&Boolean(onOpenMail);
 useEffect(()=>{
  setMailNotices([]);setUnreadMailCount(0);
  if(!mailEnabled)return;
  let active=true,loading=false;
  async function refreshMail(){
   if(loading||!active||!isPanelActive())return;
   loading=true;
   try{
    const session=(await db.auth.getSession()).data.session;
    if(!active||session?.user.id!==userId)return;
    const response=await fetch(brokerageHome?'/api/rv-mail/brokerage/?view=notifications':'/api/rv-mail/mailbox/?view=notifications',{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!response.ok)return;
    const result=await response.json();
    if(active&&Array.isArray(result.items)){setMailNotices(result.items);setUnreadMailCount(Math.max(result.items.length,Number(result.count)||0));}
   }catch{/* Mail availability must not interrupt reminders and other notifications. */}
   finally{loading=false;}
  }
  void refreshMail();
  const timer=setInterval(()=>void refreshMail(),15000);
  const focus=()=>void refreshMail();window.addEventListener('focus',focus);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',focus);};
 },[db,userId,mailEnabled,brokerageHome,isPanelActive]);
 // All signing requests belong to their individual sender, even on a brokerage home.
 const signEnabled=!database&&Boolean(onOpenSignVolt);
 useEffect(()=>{
  setSignNotices([]);setUnreadSignCount(0);
  if(!signEnabled)return;
  let active=true,loading=false;
  async function refreshSign(){
   if(!active||loading||!isPanelActive())return;
   loading=true;
   try{
    const result=await db.from('rv_signvolt_notifications').select('id,envelope_id,event_type,title,signer_name,created_at',{count:'exact'})
     .eq('user_id',userId).is('read_at',null).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
    if(active&&!result.error){const rows=(result.data||[]) as SignNotice[];setSignNotices(rows);setUnreadSignCount(Math.max(rows.length,result.count||0))}
   }catch{/* Signing notifications must not interrupt other dashboard functions. */}
   finally{loading=false}
  }
  void refreshSign();
  const timer=setInterval(()=>void refreshSign(),15000);
  const focus=()=>void refreshSign();window.addEventListener('focus',focus);
  return()=>{active=false;clearInterval(timer);window.removeEventListener('focus',focus)};
 },[db,userId,signEnabled,isPanelActive]);
 async function openSignNotice(n:SignNotice){
  if(!onOpenSignVolt||!signEnabled)return;
  let token:string|undefined;
  if(n.event_type==='ready'){try{token=await listingTurnToken(n.envelope_id)}catch(e){notify(e instanceof Error?e.message:'Signing turn unavailable.');return}}
  else if(n.event_type==='board'){if(!onOpenSignVolt(n.envelope_id,'board'))return;}
  else {
  const found=await db.from('sign_envelopes').select('id').eq('id',n.envelope_id).eq('user_id',userId).maybeSingle();
  if(found.error||!found.data){notify('This signing request is unavailable.');return}
  if(!onOpenSignVolt(n.envelope_id))return;
  }
  const result=await db.from('rv_signvolt_notifications').update({read_at:new Date().toISOString()})
   .eq('id',n.id).eq('user_id',userId).is('read_at',null);
  if(result.error){notify('Could not mark signing notification as read.');if(token)goToListingTurn(token);return}
  setSignNotices(rows=>rows.filter(x=>x.id!==n.id));setUnreadSignCount(count=>Math.max(0,count-1));if(token)goToListingTurn(token);
 }
 const openDeal=(id:string)=>window.dispatchEvent(new CustomEvent('realvolt:open-transaction',{detail:{id,office:brokerageHome}}));
 const openReminderTask=(task:Task)=>{
  const detail={id:task.contact_id,taskId:task.id,accepted:false};
  window.dispatchEvent(new CustomEvent(task.contact_id?'realvolt:open-crm-contact':'realvolt:open-crm-tasks',{detail}));
  if(!detail.accepted)notify('Open CRM → Follow-ups to view this reminder.');
 };
 async function openNotice(n:Notice){
  if(pilotPrivateActions){notify("Open the transaction module to view this file. Notification updates are disabled.");return;}
  const found=await db.from('deal_files').select('id,review_status,rv_stage').eq('id',n.deal_id).maybeSingle();
  if(found.error||!found.data){notify('Cannot open this notification’s file: '+(found.error?.message||'File unavailable'));return;}
  const deal=found.data;
  const section=deal.rv_stage==='Archived'?'Closed Files':deal.review_status==='Approved'?'Approved':deal.review_status==='Changes requested'?'Changes requested':'Review queue';
  const focus=deal.review_status==='Changes requested'&&!brokerageHome?'corrections':deal.review_status==='Submitted'&&brokerageHome?'compliance':undefined;
  const detail:{id:string;office:boolean;section?:string;focus?:string;accepted?:boolean}={id:n.deal_id,office:brokerageHome,section,focus};
  window.dispatchEvent(new CustomEvent('realvolt:open-transaction',{detail}));
  if(!detail.accepted)return;
  const r=await db.from('rv_transaction_notifications').update({read_at:new Date().toISOString()}).eq('deal_id',n.deal_id).eq('recipient_id',userId).is('read_at',null);
  if(r.error){notify('Could not clear notification: '+r.error.message);return;}
  setNotices(a=>a.filter(x=>x.deal_id!==n.deal_id));
 }
 const remaining=Math.max(0,goal-salesCount);
 const progressPercent=Math.min(100,Math.round(salesCount/Math.max(goal,1)*100));
 const progressMessage=remaining>0?`${remaining} sale${remaining===1?'':'s'} left this month`:salesCount>goal?`Goal exceeded by ${salesCount-goal} sale${salesCount-goal===1?'':'s'}!`:'Monthly goal achieved!';

 // One unread notification per transaction prevents document-upload bursts from
 // repeating the same file. Opening a notice preserves its permanent record.
 const notificationItems:InboxItem[]=[];
 const seenDeals=new Set<string>();
 for(const n of independentAgent?[]:notices){
  if(n.read_at||!noticeDeals[n.deal_id]||seenDeals.has(n.deal_id))continue;
  seenDeals.add(n.deal_id);
  const deal=noticeDeals[n.deal_id];
  notificationItems.push({id:'notice-'+n.id,title:n.message,detail:`${deal.address||'Transaction'} · ${timeLabel(n.created_at)}`,occurredAt:n.created_at,unread:true,onOpen:()=>void openNotice(n)});
 }
 const emailItems:InboxItem[]=mailEnabled&&onOpenMail?mailNotices.map(m=>({id:'mail-'+m.id,title:'New email: '+(m.subject||'(No subject)'),detail:(m.sender||'Unknown sender')+' · '+timeLabel(m.received_at),occurredAt:m.received_at,unread:true,onOpen:()=>onOpenMail(m.id)})):[];
 notificationItems.push(...emailItems);
 const signingItems:InboxItem[]=signEnabled?signNotices.map(n=>({id:'sign-'+n.id,title:n.event_type==='ready'?'SignVolt · Your signature is required':n.event_type==='board'?'SignVolt · Listing ready for board submission':n.event_type==='completed'?'SignVolt · Document completed':n.event_type==='signed'?'SignVolt · '+(n.signer_name||'Signer')+' signed':'SignVolt · '+(n.signer_name||'Signer')+' opened the document',detail:n.title+' · '+timeLabel(n.created_at),occurredAt:n.created_at,unread:true,onOpen:()=>void openSignNotice(n)})):[];
 notificationItems.push(...signingItems);
 notificationItems.sort((a,b)=>Date.parse(b.occurredAt||'1970-01-01')-Date.parse(a.occurredAt||'1970-01-01'));
 const notificationCount=notificationItems.length+(mailEnabled?Math.max(0,unreadMailCount-emailItems.length):0)+(signEnabled?Math.max(0,unreadSignCount-signingItems.length):0);
 // Dates in Upcoming are property and transaction deadlines, not reminder tasks.
 const {originalKeys:ownMilestoneKeys,reminders:autoReminders,upcoming:autoUpcoming}=partitionDealReminders(independentAgent?[]:dealReminders,today);
 const openOwnDeal=(id:string)=>window.dispatchEvent(new CustomEvent('realvolt:open-transaction',{detail:{id,office:false}}));
 const labelMilestone=(x:DealReminder)=>({id:'milestone-'+x.deal_id+'-'+x.milestone,title:x.milestone,detail:x.address+(x.due_on?' · '+(x.due_on<today?'Overdue — ':'')+dateLabel(x.due_on):' · '+x.missing_count+' missing'),onOpen:()=>openOwnDeal(x.deal_id)} as InboxItem);
 const upcomingTxItems=(independentAgent?[]:dates).filter(x=>x.next_date&&x.next_date>=today&&!ownMilestoneKeys.has(reminderKey(x.id,x.next_date!,nextDateTitle(x)))).map(x=>({
  date:x.next_date!,item:{id:'tx-'+x.id,title:`${nextDateTitle(x)} · ${dateLabel(x.next_date!)}`,detail:x.address,onOpen:()=>openDeal(x.id)} as InboxItem
 }));
 const upcomingItems:InboxItem[]=[...upcomingTxItems,...autoUpcoming.map(x=>({date:x.due_on!,item:labelMilestone(x)}))].sort((a,b)=>a.date.localeCompare(b.date)).map(x=>x.item);
 // All unfinished personal reminders and dated CRM follow-ups stay here,
 // including overdue dates. They are not repeated in Upcoming.
 const reminderItems:InboxItem[]=[
  ...autoReminders.map(x=>({date:x.due_on||today,item:labelMilestone(x)})),
  ...entries.filter(x=>!x.completed).map(x=>({
   date:x.event_date,item:{id:'date-'+x.id,title:x.title,detail:`${x.event_date<today?'Overdue · ':''}Reminder · ${dateLabel(x.event_date)}`,onOpen:()=>setEditing({...x})} as InboxItem
  })),
  ...tasks.filter(x=>x.due_date).map(x=>({
   date:x.due_date!,item:{id:'task-'+x.id,title:x.title,detail:`${x.due_date!<today?'Overdue · ':''}CRM follow-up · ${dateLabel(x.due_date!)}`,
    onOpen:()=>openReminderTask(x)} as InboxItem
  })),
 ].sort((a,b)=>a.date.localeCompare(b.date)).map(x=>x.item);
 const completedReminderItems:InboxItem[]=entries.filter(x=>x.completed).sort((a,b)=>b.event_date.localeCompare(a.event_date)).map(x=>({id:'completed-date-'+x.id,title:x.title,detail:'Completed reminder · '+dateLabel(x.event_date),onOpen:()=>setEditing({...x})}));
 const tabs:InboxTab[]=[
  {key:'new',label:'Notifications',count:notificationCount,items:notificationItems,unreadCount:notificationCount,empty:'You are all caught up.'},
  {key:'upcoming',label:'Upcoming Dates',count:upcomingItems.length,items:upcomingItems,empty:independentAgent?'No upcoming dates.':'No upcoming transaction dates.'},
  {key:'reminders',label:'Reminder Dates',count:reminderItems.length,items:reminderItems,empty:'No outstanding reminders.',history:{label:'Completed reminders',items:completedReminderItems,empty:'No completed reminders.'}},
 ];
 return <section className={styles.personalCard} ref={attachPanel} data-rv-dashboard-panel="" aria-label={brokerageHome?'Brokerage home workspace':'Agent home workspace'}>
  {dealReminderError&&<p className="hint" role="status">{dealReminderError}</p>}
  <div className={styles.personalMain}>
   <div className={styles.personalLeft}>
    <p className={styles.eyebrow}>{brokerageHome?'BROKERAGE WORKSPACE':'YOUR PERSONAL WORKSPACE'}</p>
    {quoteEditing?<form className={styles.quoteEditor} onSubmit={e=>void savePref('quote',e)}>
     <label className={styles.srOnly} htmlFor="rv-home-quote">Your quote</label>
     <textarea id="rv-home-quote" autoFocus value={quoteDraft} maxLength={240} rows={2} onChange={e=>setQuoteDraft(e.target.value)} placeholder="Write your quote…" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();setQuoteEditing(false)}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
     <div className={styles.miniActions}><button className={styles.miniPrimary} disabled={settingsBusy}>Save</button><button type="button" disabled={settingsBusy} onClick={()=>setQuoteEditing(false)}>Cancel</button></div>
    </form>:<button type="button" className={styles.quoteDisplay} disabled={pilotPrivateActions&&brokerageHome} onClick={()=>{setQuoteDraft(quote);setQuoteEditing(true)}} aria-label="Edit the displayed quote directly"><span>“{quote||DEFAULT_QUOTE}”</span></button>}
    <div className={styles.goalHeader}><span>{brokerageHome?'Office monthly sales goal':'Monthly sales goal'}</span><button type="button" disabled={pilotPrivateActions&&brokerageHome} onClick={()=>{setGoalDraft(String(goal));setGoalEditing(v=>!v)}} className={styles.goalEdit} aria-label="Change monthly sales goal">Change goal</button></div>
    {goalEditing?<form className={styles.goalForm} onSubmit={e=>void savePref('goal',e)}><label htmlFor="rv-goal-input" className={styles.srOnly}>Monthly sales target</label><input id="rv-goal-input" type="number" min="1" max="10000" step="1" value={goalDraft} onChange={e=>setGoalDraft(e.target.value)} required/><button className={styles.miniPrimary} disabled={settingsBusy}>Save</button><button type="button" disabled={settingsBusy} onClick={()=>setGoalEditing(false)}>Cancel</button></form>:<>
     <div className={styles.goalNumbers}><strong>{salesCount}</strong><span>of {goal} firm sales</span></div>
     <div className={styles.goalTrack} role="progressbar" aria-label="Monthly firm sales goal progress" aria-valuenow={salesCount} aria-valuemin={0} aria-valuemax={Math.max(goal,salesCount)}><div className={styles.goalFill} style={{width:`${progressPercent}%`}}/></div>
     <p className={styles.goalMessage}>{progressMessage}</p>
    </>}
    {settingsError&&<p className={styles.goalError} role="alert">{settingsError}</p>}
    {salesError&&<p className={styles.goalError} role="status">{salesError}</p>}
    {error&&<p className={styles.goalError} role="alert">{error}</p>}
   </div>
   <div className={styles.personalRight}><SmartInbox037 tabs={tabs} scrollAll headerAction={<div className={styles.personalTopButton}><button className="btn primary" type="button" disabled={busy} onClick={()=>setEditing({title:'',event_date:today,notes:'',completed:false})}>+ Add reminder</button></div>} autoOpenUnread preferredUnreadTab={notificationItems.length?'new':undefined} ariaLabel={brokerageHome?'Brokerage workspace updates':'Agent workspace updates'}/></div>
  </div>
 {editing&&<div className={styles.reminderOverlay} onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setEditing(null)}}>
  <section className={styles.reminderModal} role="dialog" aria-modal="true" aria-labelledby="rv-reminder-dialog-title">
   <div className={styles.reminderModalHead}>
    <div><p className={styles.eyebrow}>PERSONAL WORKSPACE</p><h2 id="rv-reminder-dialog-title">{editing.id?'Edit reminder':'Add reminder'}</h2><p>Keep your follow-ups and important dates together.</p></div>
    <button type="button" className={styles.reminderClose} onClick={()=>setEditing(null)} disabled={busy} aria-label="Close reminder popup">×</button>
   </div>
   <form className={styles.reminderForm} onSubmit={save}>
    <div className={styles.editorGrid}>
     <label htmlFor="rv-reminder-title">Reminder<input id="rv-reminder-title" autoFocus required maxLength={200} placeholder="e.g. Call buyer about financing" value={editing.title} onChange={e=>setEditing({...editing,title:e.target.value})}/></label>
     <label htmlFor="rv-reminder-date">Date<input id="rv-reminder-date" type="date" required value={editing.event_date} onChange={e=>setEditing({...editing,event_date:e.target.value})}/></label>
    </div>
    <label htmlFor="rv-reminder-notes">Notes (optional)<textarea id="rv-reminder-notes" rows={3} maxLength={4000} placeholder="Add details or a follow-up plan…" value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/></label>
    <div className={styles.editorActions}>
     <button type="submit" className="btn primary" disabled={busy}>{busy?'Saving…':'Save reminder'}</button>
     <button type="button" className="btn" onClick={()=>setEditing(null)} disabled={busy}>Cancel</button>
     {editing.id&&<><button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{const r=await db.from('agent_personal_dates').update({completed:!editing.completed}).eq('id',editing.id).eq('user_id',userId);if(r.error)throw r.error;setEditing(null)})}>{editing.completed?'Reopen reminder':'Mark completed'}</button><button type="button" className="btn" disabled={busy} onClick={()=>{if(window.confirm('Delete this personal reminder?'))void run(async()=>{const r=await db.from('agent_personal_dates').delete().eq('id',editing.id).eq('user_id',userId);if(r.error)throw r.error;setEditing(null)})}}>Delete</button></>}
    </div>
   </form>
  </section>
 </div>}
 </section>;
}
