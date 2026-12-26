'use client';
import {useEffect,useState,type FormEvent} from 'react';
import ComposeFiles,{type ComposeFile} from './compose-files-182n';
import MailAttachments from './mail-attachments-182m';
import EmailStudio166 from './email-studio-166';
import MailSettings182K1 from './mail-settings-182k1';
import BrokerageMail from './brokerage-mail-147';
import {mailNavigation,officeFolderFor,type MailboxScope,type OfficeFolder} from '../lib/rv-mail-navigation-237';
import {getSupabase} from '../lib/supabase';
import {Inbox,Send,FileText,Clock,Trash2,Plus,RefreshCw,Search,ArrowLeft,Mail,Reply,Forward,Settings,Building2} from 'lucide-react';
import './rv-mail-182f1.css';
export async function socialLogin(provider:'google'|'azure'){const db=getSupabase();if(!db)throw new Error('Supabase configuration missing');const r=await db.auth.signInWithOAuth({provider,options:{redirectTo:location.origin+'/workspace?mail=onboarding',...(provider==='azure'?{scopes:'email'}:{})}});if(r.error)throw r.error;}
type Message={id:string;recipient:string;subject:string;body:string;sender?:string;status?:string;created_at?:string;received_at?:string;updated_at?:string;read_at?:string|null;trashed?:boolean;attachment_count?:number;contact_id?:string|null};
type Schedule={id:string;recipient:string;subject:string;status:string;due_at:string;contact_id:string|null};
type Data={testOnly?:boolean;senderUnavailable?:boolean;baseSender?:{email:string;display_name:string};sender:{email:string;display_name:string};inbox:Message[];sent:Message[];drafts:Message[];scheduled:Schedule[]};
async function api(path:string,body?:object){const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch(path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();if(!r.ok)throw new Error(data.error||'Mail request failed');return data;}
const mailbox='/api/rv-mail/mailbox', transport='/api/rv-mail';
export default function RealVoltMail({contact,notify,requireConsent=false,hideBrokerageSettings=false,initialMessageId,isBrokerageAdmin=false}:{isBrokerageAdmin?:boolean;hideBrokerageSettings?:boolean;initialMessageId?:string;requireConsent?:boolean;contact?:{id:string;email:string;full_name:string};notify:(s:string)=>void}){
 const [mailboxChoice,setMailboxChoice]=useState<MailboxScope|null>(null);
 // A personal notification always opens the private inbox. Otherwise admins start
 // in the shared office mailbox; agents and CRM contact screens stay personal.
 const {canUseOffice,scope,folders}=mailNavigation({admin:isBrokerageAdmin,hideBrokerage:hideBrokerageSettings,contact:!!contact,personalNotification:!!initialMessageId,choice:mailboxChoice});
 const [officeFolder,setOfficeFolder]=useState<OfficeFolder>('inbox'),[officeSender,setOfficeSender]=useState(''),[officeRefresh,setOfficeRefresh]=useState(0),[officeNavKey,setOfficeNavKey]=useState(0),[settingsOpen,setSettingsOpen]=useState(false);
 const [files,setFiles]=useState<ComposeFile[]>([]);
 const [data,setData]=useState<Data|null>(null),[folder,setFolder]=useState(contact?'Compose':'Inbox'),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<Message|null>(null),[to,setTo]=useState(contact?.email||''),[subject,setSubject]=useState(''),[body,setBody]=useState(''),[draft,setDraft]=useState<string|null>(null),[search,setSearch]=useState(''),[branded,setBranded]=useState(false),[due,setDue]=useState(''),[marketing,setMarketing]=useState(false),[senderName,setSenderName]=useState(''),[mailingAddress,setMailingAddress]=useState('');
 async function load(){try{await api(mailbox,{action:'provision'});setData(await api(mailbox));setError('');return true;}catch(e){setError((e as Error).message);return false;}}
 useEffect(()=>{
  let active=true;
  void (async()=>{
   const loaded=await load();
   if(!active||!loaded||!initialMessageId||contact)return;
   try{
    const result=await api(mailbox+'?message='+encodeURIComponent(initialMessageId));
    if(!active)return;
    const message=result.message as Message;
    if(!message||message.id!==initialMessageId)throw new Error('Message unavailable');
    setFolder('Inbox');setSelected(message);
    if(!message.read_at){
     await api(mailbox,{action:'read',id:message.id});
     if(active)setData(d=>d?{...d,inbox:d.inbox.map(m=>m.id===message.id?{...m,read_at:new Date().toISOString()}:m)}:d);
    }
   }catch(e){if(active)setError((e as Error).message);}
  })();
  return()=>{active=false;};
 },[]);
 function compose(m?:Message,kind?:string){setFiles([]);setDraft(kind==='draft'?m?.id||null:null);setTo(contact?.email||(kind==='reply'?(m?.sender?.match(/<([^<>]+)>/)?.[1]||m?.sender||''):kind==='draft'?m?.recipient||'':''));setSubject(kind==='reply'?'Re: '+(m?.subject||''):kind==='forward'?'Fwd: '+(m?.subject||''):m?.subject||'');setBody(kind==='reply'||kind==='forward'?'\n\n--- Original message ---\n'+(m?.body||''):m?.body||'');setDue('');setMarketing(false);setBranded(false);setSelected(null);setFolder('Compose');}
 async function run(fn:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await fn();await load();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function send(e:FormEvent){e.preventDefault();if(busy||!data||data.senderUnavailable)return;await run(async()=>{const r=await api(transport,{action:due?'schedule':'send',dueAt:due?new Date(due).toISOString():undefined,to:contact?.email||to,contactId:contact?.id,requireConsent,subject,body,branded,marketing,senderName,mailingAddress,expectedSender:data.sender.email,attachments:files.map(({filename,content})=>({filename,content}))});if(!['accepted','queued'].includes(r.status))throw new Error('Delivery not confirmed. Check Sent before retrying.');if(draft){try{await api(mailbox,{action:'deleteDraft',id:draft});}catch{notify('Message submitted; saved draft could not be removed.');}}notify(r.status==='queued'?'Email scheduled':'Accepted by Resend. Delivery not yet confirmed.');setFiles([]);setDraft(null);setSubject('');setBody('');setDue('');setFolder(r.status==='queued'?'Scheduled':'Sent');});}
 const rows=(folder==='Inbox'?data?.inbox.filter(m=>!m.trashed):folder==='Trash'?data?.inbox.filter(m=>m.trashed):folder==='Drafts'?data?.drafts:folder==='Sent'?data?.sent:[])||[];
 const visible=rows.filter(m=>(!contact||m.contact_id===contact.id)&&[m.subject,m.sender,m.recipient,m.body].join(' ').toLowerCase().includes(search.toLowerCase()));
 const currentFolder=settingsOpen?'Settings':scope==='office'?({compose:'Compose',inbox:'Inbox',sent:'Sent',drafts:'Drafts',settings:'Settings'}[officeFolder]):folder;
 function openFolder(f:string){
  if(f==='Settings'){setSettingsOpen(true);return;}
  setSettingsOpen(false);
  if(scope==='office'){const next=officeFolderFor(f);if(next){setOfficeFolder(next);setOfficeNavKey(v=>v+1);}return;}
  if(f==='Compose'){if(folder!=='Compose')compose();}else{setFolder(f);setSelected(null);setSearch('');}
 }
 function switchMailbox(next:'office'|'personal'){setMailboxChoice(next);setSettingsOpen(false);if(next==='office'){setOfficeFolder('inbox');setOfficeNavKey(v=>v+1);setOfficeRefresh(v=>v+1);}else{setFolder('Inbox');setSelected(null);setSearch('');void load();}}
 function refreshOffice(){setOfficeRefresh(v=>v+1);}
 function settingsChanged(){refreshOffice();void load();}

 const icons={Compose:Plus,Inbox,Sent:Send,Drafts:FileText,Scheduled:Clock,Trash:Trash2,Settings};
 const folderCount=(f:string)=>f==='Inbox'?data?.inbox.filter(m=>!m.trashed&&!m.read_at).length:undefined;
 const dateLabel=(m:Message)=>{const d=new Date(m.received_at||m.created_at||m.updated_at||'');return Number.isNaN(d.getTime())?'':d.toLocaleString();};
 return <section className={'rvmail182f1 panel'+(contact?' rvmail-embedded':'')} aria-label={contact?'Email '+contact.full_name:'RealVolt Mail'}>
  <header className="rvm-header"><div><h2>{contact?'Email '+contact.full_name:'RealVolt Mail'}</h2>{scope==='personal'&&data?.testOnly&&<p>Mailbox created. During testing, send only to your verified login email. Scheduling and client delivery remain restricted.</p>}{scope==='office'?<p>Shared brokerage mailbox{officeSender&&<> · <strong>{officeSender}</strong></>}</p>:data&&<p>{data.sender.display_name} <span>&lt;{data.sender.email}&gt;</span>{data.baseSender&&data.baseSender.email!==data.sender.email&&<> · RealVolt address: {data.baseSender.email}</>}</p>}</div><div className="rvm-mailbox-controls">{canUseOffice&&scope==='office'&&<button type="button" className="btn" onClick={()=>switchMailbox('personal')}><Mail size={16}/> My personal mail{(folderCount('Inbox')||0)>0&&<small className="rvms-count">{folderCount('Inbox')}</small>}</button>}{canUseOffice&&scope==='personal'&&<button type="button" className="btn" onClick={()=>switchMailbox('office')}><Building2 size={16}/> Back to brokerage mailbox</button>}<button type="button" className="btn rvm-refresh" disabled={scope==='personal'&&busy} onClick={()=>scope==='office'?refreshOffice():void load()}><RefreshCw size={16}/> Refresh</button></div></header>
  {scope==='personal'&&error&&<div className="rvm-alert" role="alert">{error}</div>}{scope==='personal'&&data?.senderUnavailable&&<div className="rvm-alert" role="alert">Outgoing email is unavailable. Check Email Settings. Your Inbox, Sent and Drafts are still accessible.</div>}
  <div className="rvm-layout">
   <nav className="rvm-nav" aria-label="Mail folders">{folders.map(f=>{const Icon=icons[f as keyof typeof icons];const count=scope==='personal'?folderCount(f):undefined;return <button key={f} type="button" className={'rvm-nav-item'+(f==='Compose'?' rvm-compose-nav':'')+(currentFolder===f?' rvm-active':'')} aria-current={currentFolder===f?'page':undefined} onClick={()=>openFolder(f)}><Icon size={17}/><span>{f==='Settings'?'Email Settings':f}</span>{!!count&&<small>{count}</small>}</button>})}</nav>
   <div className="rvm-content">
    {settingsOpen&&!contact&&<MailSettings182K1 hideBrokerageSettings={hideBrokerageSettings||!canUseOffice} defaultTab={scope==='office'?'office':'personal'} onOpenPersonal={canUseOffice&&scope==='office'?()=>switchMailbox('personal'):undefined} sender={data?.baseSender||data?.sender||{email:'',display_name:''}} notify={notify} onChange={settingsChanged}/>}
    {canUseOffice&&<div className="rvm-mail-pane" hidden={settingsOpen||scope!=='office'}><BrokerageMail notify={notify} showDomain={false} folder={officeFolder} navigationKey={officeNavKey} onFolderChange={setOfficeFolder} refreshKey={officeRefresh} onSenderChange={setOfficeSender}/></div>}
    <div className="rvm-mail-pane" hidden={settingsOpen||scope!=='personal'}>
    {!data?<div className="rvm-empty"><Mail size={32}/><p>{error?'Managed mailbox could not be loaded. Refresh to try again.':'Loading your managed mailbox…'}</p></div>:folder==='Compose'?<form className="rvm-form" onSubmit={send}>
     <div className="rvm-title"><h3>{draft?'Edit draft':'New message'}</h3><span className="rvm-subtle">{data.sender.email}</span></div>
     <label className="rvm-field rvm-address"><span>To</span><input type="email" required value={contact?.email||to} readOnly={!!contact} placeholder="Recipient email address" onChange={e=>setTo(e.target.value)}/></label>
     <label className="rvm-field rvm-address"><span>Subject</span><input required maxLength={180} value={subject} placeholder="Enter a subject" onChange={e=>setSubject(e.target.value)}/></label>
     <label className="rvm-field rvm-body"><span>Message</span><textarea rows={12} required maxLength={10000} value={body} placeholder="Write your email…" onChange={e=>setBody(e.target.value)}/></label>
     <ComposeFiles files={files} onChange={setFiles} disabled={busy}/>
     <details className="rvm-tools"><summary>Templates &amp; email signature</summary><EmailStudio166 onBrand={setBranded} name={contact?.full_name} notify={notify} onTemplate={(s,b)=>{setSubject(s);setBody(b)}} onSignature={sig=>{if(!branded)setBody(v=>(v.trimEnd()+'\n\n'+sig).trimStart());}}/></details>
     {contact&&<div className="rvm-options"><label className="rvm-check"><input type="checkbox" checked={marketing} onChange={e=>{setMarketing(e.target.checked);setDue('');}}/> Marketing email (opt-in required)</label>{marketing?<><label className="rvm-field"><span>Sender name</span><input required value={senderName} onChange={e=>setSenderName(e.target.value)}/></label><label className="rvm-field"><span>Mailing address</span><input required value={mailingAddress} onChange={e=>setMailingAddress(e.target.value)}/></label></>:<label className="rvm-field"><span>Schedule (opted-in contacts only)</span><input type="datetime-local" value={due} onChange={e=>setDue(e.target.value)}/></label>}</div>}
     <div className="rvm-actions"><button type="submit" className="btn primary" disabled={busy||data.senderUnavailable||files.length>0&&!!(due||marketing||branded)}><Send size={16}/>{due?'Schedule':'Send email'}</button>{!contact&&<button type="button" className="btn" disabled={busy||files.length>0} onClick={()=>void run(async()=>{const r=await api(mailbox,{action:'draft',id:draft,recipient:to,subject,body});setDraft(r.id);notify('Draft saved');})}>Save draft</button>}<span className="rvm-subtle">{body.length.toLocaleString()} / 10,000</span></div>
    </form>:folder==='Scheduled'?<><div className="rvm-title"><h3>Scheduled</h3></div>{data.scheduled.filter(m=>!contact||m.contact_id===contact.id).length===0&&<div className="rvm-empty"><Clock size={30}/><b>No scheduled emails</b></div>}{data.scheduled.filter(m=>!contact||m.contact_id===contact.id).map(m=><div key={m.id} className="rvm-scheduled"><div><b>{m.subject}</b><p>{m.recipient} · {new Date(m.due_at).toLocaleString()} · {m.status}</p></div>{m.status==='queued'&&<button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{await api(transport,{action:'cancel',id:m.id});})}>Cancel</button>}</div>)}</>:selected?<article className="rvm-reading"><button type="button" className="btn" onClick={()=>setSelected(null)}><ArrowLeft size={16}/> Back to {folder}</button><h3>{selected.subject||'(No subject)'}</h3><div className="rvm-meta"><b>From: {selected.sender||data.sender.email}</b><span>To: {selected.recipient}</span><span>{dateLabel(selected)} {selected.status&&' · '+selected.status}</span></div><div className="rvm-message">{selected.body}</div>{folder==='Sent'&&<MailAttachments key={'sent-'+selected.id} message={selected.id} archive/>}{!!selected.attachment_count&&<MailAttachments key={selected.id} message={selected.id} count={selected.attachment_count||0}/>}<div className="rvm-actions">{folder==='Inbox'&&<button type="button" className="btn" onClick={()=>compose(selected,'reply')}><Reply size={16}/> Reply</button>}{(folder==='Inbox'||folder==='Sent')&&<button type="button" className="btn" onClick={()=>compose(selected,'forward')}><Forward size={16}/> Forward text</button>}{(folder==='Inbox'||folder==='Trash')&&<button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{await api(mailbox,{action:folder==='Trash'?'restore':'trash',id:selected.id});setSelected(null);})}>{folder==='Trash'?'Restore':'Move to trash'}</button>}{folder==='Drafts'&&<><button type="button" className="btn" onClick={()=>compose(selected,'draft')}>Edit draft</button><button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{await api(mailbox,{action:'deleteDraft',id:selected.id});setSelected(null);})}>Delete draft</button></>}</div></article>:<><div className="rvm-title"><h3>{folder}</h3><span className="rvm-subtle">{visible.length} messages</span></div><label className="rvm-search"><Search size={18}/><input aria-label="Search recent mail" placeholder="Search recent mail" value={search} onChange={e=>setSearch(e.target.value)}/></label>{visible.length===0&&<div className="rvm-empty"><Inbox size={34}/><b>{search?'No matching emails':`No messages in ${folder.toLowerCase()}`}</b><span>{folder==='Inbox'&&!search?'New incoming emails will appear here.':''}</span></div>}{visible.map(m=><button key={m.id} type="button" className={'rvm-message-row'+(folder==='Inbox'&&!m.read_at?' rvm-unread':'')} onClick={()=>{setSelected(m);if(folder==='Inbox'&&!m.read_at)void run(async()=>{await api(mailbox,{action:'read',id:m.id});});}}><span className="rvm-row-person">{folder==='Inbox'||folder==='Trash'?m.sender:m.recipient}</span><span className="rvm-row-main"><b>{m.subject||'(No subject)'}</b><span>{m.body||''}</span></span><span className="rvm-row-date">{dateLabel(m)}{m.status&&<small>{m.status}</small>}{folder==='Inbox'&&!m.read_at&&<small>Unread</small>}</span></button>)}</>}
    <p className="rvm-footnote">Recent 100 records per folder. Inbound text only. Provider acceptance is not delivery confirmation. Marketing email requires opt-in and unsubscribe controls.</p>
    </div>
   </div>
  </div>
 </section>;
}



