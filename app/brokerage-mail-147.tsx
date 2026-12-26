'use client';
import {useEffect,useState} from 'react';
import ComposeFiles,{type ComposeFile} from './compose-files-182n';
import MailAttachments from './mail-attachments-182m';
import ManagedDomain182F from './managed-domain-182f';
import MailHistory,{mailStatus} from './mail-history-152';
import {MailStatus} from './mail-design-236';
import {ArrowLeft,Inbox,Send,Plus,Settings,RefreshCw,Building2,Reply,FileText,Trash2} from 'lucide-react';
import {getSupabase} from '../lib/supabase';
import type {OfficeFolder} from '../lib/rv-mail-navigation-237';
type Row={body?:string|null;id:string;recipient:string;subject:string;status:string;created_at:string;sender:string};
type Draft={id:string;recipient:string;subject:string;body:string;updated_at:string};
type Incoming={id:string;recipient:string;sender:string;subject:string;body:string;attachment_count:number;received_at:string};
export default function BrokerageMail({notify,showDomain=true,refreshKey=0,folder,navigationKey=0,initialMessageId,onFolderChange,onSenderChange,onSettingsChange}:{notify:(s:string)=>void;showDomain?:boolean;refreshKey?:number;folder?:OfficeFolder;navigationKey?:number;initialMessageId?:string;onFolderChange?:(folder:OfficeFolder)=>void;onSenderChange?:(email:string)=>void;onSettingsChange?:()=>void}){
 const [internalView,setInternalView]=useState<OfficeFolder>('inbox');
 const embedded=folder!==undefined;
 const view=folder??internalView;
 function setView(next:OfficeFolder){if(embedded)onFolderChange?.(next);else setInternalView(next);}
 const [files,setFiles]=useState<ComposeFile[]>([]),[to,setTo]=useState(''),[subject,setSubject]=useState(''),[body,setBody]=useState(''),[sentOpen,setSentOpen]=useState<string|null>(null);
 const [drafts,setDrafts]=useState<Draft[]>([]),[draftsAvailable,setDraftsAvailable]=useState(false),[draft,setDraft]=useState<{id:string;updated_at:string}|null>(null);
 const [custom,setCustom]=useState<{email:string;status:string;enabled:boolean}|null>(null);
 const [managed,setManaged]=useState<{email:string;canChoose:boolean}|null>(null),[local,setLocal]=useState('');
 const [inbox,setInbox]=useState<Incoming[]>([]),[opened,setOpened]=useState<string|null>(null),[openedMessage,setOpenedMessage]=useState<Incoming|null>(null);
 const [history,setHistory]=useState<Row[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(true),[sender,setSender]=useState(''),[sending,setSending]=useState(false);
 async function load(){setBusy(true);try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage/',{headers:{Authorization:'Bearer '+session.access_token}});if(!r.ok)throw new Error('Brokerage history unavailable');const d=await r.json();setHistory(d.history||[]);setInbox(d.inbox||[]);setDrafts(d.drafts||[]);setDraftsAvailable(d.draftsAvailable===true);setSender(d.connection?.email||'');onSenderChange?.(d.connection?.email||'');setManaged(d.managedAddress||null);setCustom(d.customAddress||null);setLocal(d.managedAddress?.canChoose?'':(d.managedAddress?.email||'').split('@')[0]);setError('');}catch(e){setHistory([]);setInbox([]);setDrafts([]);setDraftsAvailable(false);setSender('');onSenderChange?.('');setManaged(null);setCustom(null);setError((e as Error).message);}finally{setBusy(false);}}
 async function provision(){setSending(true);try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'provision'})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Mailbox setup failed');await load();onSettingsChange?.();}catch(e){setError((e as Error).message);}finally{setSending(false);}}
 async function chooseSender(useCustom:boolean){if(sending||busy||!custom||custom.status!=='ready')return;setSending(true);setError('');try{
 const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');
 const r=await fetch('/api/rv-mail/domains/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(useCustom?{action:'activateSender',local:custom.email.split('@')[0]}:{action:'disableSender'})});
 const d=await r.json();if(!r.ok)throw new Error(d.error||'Unable to change sending address');await load();onSettingsChange?.();notify('Office sending address updated.');
 }catch(e){setError((e as Error).message);}finally{setSending(false);}}
 async function saveSharedAddress(){setSending(true);setError('');try{
 const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');
 const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'profile',local})});
 const d=await r.json();if(!r.ok)throw new Error(d.error||'Could not save shared address');
 await load();notify('Short brokerage email saved. Replies to the old address are preserved.');onSettingsChange?.();
 }catch(e){setError((e as Error).message);}finally{setSending(false);}}
 async function test(){setSending(true);try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session?.user.email)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'send',to:session.user.email,subject:'RealVolt brokerage sender test',body:'This is a dummy brokerage email test. No client records are included.',requestId:crypto.randomUUID(),expectedSender:sender})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Mail not confirmed');await load();}catch(e){setError((e as Error).message);}finally{setSending(false);}}
 async function compose(){if(!sender||sending||busy)return;setSending(true);setError('');try{const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'send',to,subject,body,requestId:crypto.randomUUID(),expectedSender:sender,attachments:files.map(({filename,content})=>({filename,content}))})});const d=await r.json();if(!r.ok)throw new Error(d.error||'Email not confirmed');if(draft){try{await draftRequest({action:'deleteDraft',id:draft.id,updatedAt:draft.updated_at});}catch{notify('Email accepted. The saved draft was not removed; check Sent before retrying.');}}setDraft(null);setTo('');setSubject('');setBody('');setFiles([]);setView('sent');await load();}catch(e){setError((e as Error).message);}finally{setSending(false);}}
 async function draftRequest(payload:object){
 const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');
 const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 const d=await r.json();if(!r.ok)throw new Error(d.error||'Draft unavailable');return d;
 }
 async function saveDraft(){if(sending||busy||!draftsAvailable||files.length)return;setSending(true);setError('');try{await draftRequest({action:'draft',id:draft?.id,updatedAt:draft?.updated_at,recipient:to,subject,body});setDraft(null);setTo('');setSubject('');setBody('');notify('Office draft saved');setView('drafts');await load();}catch(e){setError((e as Error).message);}finally{setSending(false);}}
 async function removeDraft(d:Draft){if(sending||busy)return;setSending(true);setError('');try{await draftRequest({action:'deleteDraft',id:d.id,updatedAt:d.updated_at});if(draft?.id===d.id){setDraft(null);setTo('');setSubject('');setBody('');setFiles([]);}notify('Office draft deleted');await load();}catch(e){setError((e as Error).message);}finally{setSending(false);}}
 function editDraft(d:Draft){setDraft({id:d.id,updated_at:d.updated_at});setTo(d.recipient);setSubject(d.subject);setBody(d.body);setFiles([]);setView('compose');}
 useEffect(()=>{void load()},[refreshKey]);
 useEffect(()=>{setOpened(null);setSentOpen(null);},[view,navigationKey]);
 useEffect(()=>{if(initialMessageId)setOpened(initialMessageId);},[initialMessageId]);
 useEffect(()=>{
  if(!opened||view!=='inbox')return;
  let active=true;
  void (async()=>{try{
   const session=(await getSupabase()?.auth.getSession())?.data.session;if(!session)throw new Error('Sign in again');
   const r=await fetch('/api/rv-mail/brokerage/',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},body:JSON.stringify({action:'read',id:opened})});
   const data=await r.json();if(!r.ok||data.message?.id!==opened)throw new Error('Message unavailable');
   if(active)setOpenedMessage(data.message);
  }catch(e){if(active)setError((e as Error).message);}})();
  return()=>{active=false;};
 },[opened,view]);
 const incoming=inbox.find(m=>m.id===opened)||(openedMessage?.id===opened?openedMessage:null),sent=history.find(m=>m.id===sentOpen);
 const sections=[{id:'inbox' as const,label:'Inbox',icon:Inbox},{id:'sent' as const,label:'Sent',icon:Send},{id:'drafts' as const,label:'Drafts',icon:FileText},{id:'settings' as const,label:'Mailbox settings',icon:Settings}];
 function openCompose(){setView('compose');}
 return <div className="rvms-office">
 {!embedded&&<div className="rvms-office-summary"><div className="rvms-domain-mark"><Building2 size={25}/></div><div className="rvms-domain-info"><span className="rvms-caption">Shared brokerage mailbox</span><h3>{sender||'Brokerage Mail'}</h3><p className="rvms-help">Shared office and lawyer correspondence · Administrator access only</p></div><button type="button" className="btn primary" disabled={!sender||busy} onClick={openCompose}><Plus size={17}/> Compose</button></div>}
 {error&&<p className="rvms-error" role="alert">{error}</p>}
 {!sender&&!busy&&!error&&<div className="rvms-card"><h3>Create a brokerage mailbox</h3><p className="rvms-help">Set up a dedicated shared address for office correspondence.</p><div className="rvms-actions"><button type="button" className="btn primary" disabled={sending||busy} onClick={()=>void provision()}>Create brokerage mailbox</button></div></div>}
 {!embedded&&<nav className="rvms-office-tabs" aria-label="Shared mailbox folders">{sections.map(item=>{const Icon=item.icon;return <button type="button" key={item.id} aria-current={view===item.id?'page':undefined} onClick={()=>{setView(item.id);setOpened(null);setSentOpen(null);}}><Icon size={16}/> {item.label}{item.id==='inbox'&&inbox.length>0&&<span className="rvms-count">{inbox.length}</span>}</button>})}{view==='compose'&&<button type="button" aria-current="page" onClick={openCompose}><Plus size={16}/> Compose</button>}<button type="button" className="rvms-refresh-office" disabled={busy} onClick={()=>void load()}><RefreshCw size={15}/> {busy?'Refreshing…':'Refresh'}</button></nav>}
 <section className={'rvms-card'+(view==='settings'?'':' rvms-message-workspace')}>
 {view==='compose'?sender?<form className="rvm-form" onSubmit={e=>{e.preventDefault();void compose()}}>
 <div className="rvms-card-head"><div><h3>{draft?'Edit office draft':'New office email'}</h3><p>From {sender}</p></div></div>
 <label className="rvm-field"><span>To</span><input type="email" required value={to} placeholder="recipient@example.com" onChange={e=>setTo(e.target.value)}/></label>
 <label className="rvm-field"><span>Subject</span><input required maxLength={180} value={subject} placeholder="Enter a subject" onChange={e=>setSubject(e.target.value)}/></label>
 <label className="rvm-field rvm-body"><span>Message</span><textarea rows={10} required maxLength={10000} value={body} placeholder="Write your email…" onChange={e=>setBody(e.target.value)}/></label>
 <ComposeFiles files={files} onChange={setFiles} disabled={sending}/><div className="rvms-actions"><button className="btn primary" disabled={sending||busy}><Send size={16}/> {sending?'Working…':'Send office email'}</button><button type="button" className="btn" disabled={sending||busy||!draftsAvailable||files.length>0} onClick={()=>void saveDraft()}>Save draft</button>{files.length>0&&<span className="rvms-help">Drafts save text only. Add attachments before sending.</span>}<span className="rvms-help">{body.length.toLocaleString()} / 10,000</span></div>
 </form>:<div className="rvm-empty"><Send size={25}/><b>{busy?'Loading sender…':'Brokerage sending address unavailable'}</b><span>Check Email Settings before sending.</span></div>:view==='settings'?<>
 <div className="rvms-card-head"><div><h3>Mailbox settings</h3><p>Choose the sending address for your single office mailbox.</p></div></div>
 {sender&&<><div className="rvms-address-display">{sender}</div>
 {custom?.status==='ready'&&managed&&<div className="rvms-office-choices" aria-label="Office sending address">
 {([{email:managed.email,useCustom:false},{email:custom.email,useCustom:true}]).map(({email,useCustom})=><button type="button" className="btn" key={String(email)} aria-pressed={sender===email} disabled={sending||busy||sender===email} onClick={()=>void chooseSender(useCustom)}><span>{email}</span>{sender===email?<MailStatus status="active" label="Selected"/>:<span>Use this address</span>}</button>)}
 </div>}
 <p className="rvms-help">One shared Inbox. Choosing a sending address does not create another mailbox.</p>
 {managed&&<details className="rvms-disclosure"><summary><span><strong>RealVolt address settings</strong><small>Existing correspondence is preserved.</small></span></summary><div className="rvm-form rvms-disclosure-body"><label className="rvm-field"><span>Office address</span><div className="rvms-email-field"><input aria-label="Shared email address" value={local} placeholder="your-brokerage-office" autoComplete="off" maxLength={48} disabled={sending||!managed.canChoose} onChange={e=>setLocal(e.target.value.toLowerCase())}/><span>@realvolt.ca</span></div></label>{managed.canChoose?<><p className="rvms-help">Choose a unique address once. Replies to your original long address still arrive in the same office inbox.</p><div className="rvms-actions"><button className="btn primary" type="button" disabled={sending||busy||!local.trim()} onClick={()=>void saveSharedAddress()}>Save brokerage email</button></div></>:<p className="rvms-help">Existing address: {managed.email}.</p>}</div></details>}
 {!custom&&<p className="rvms-help">Connect a business domain in Custom domain to use a branded sending address.</p>}
<div className="rvms-actions"><button type="button" className="btn" disabled={sending||busy} onClick={()=>void test()}>{sending?'Sending…':'Send brokerage test email'}</button></div></>}
 </>:view==='drafts'?<>
 <div className="rvms-card-head"><h3>Drafts</h3><span className="rvms-caption">{drafts.length} drafts</span></div>
 {!draftsAvailable?<div className="rvm-empty"><FileText size={30}/><b>{busy?'Loading drafts…':'Office draft storage unavailable'}</b></div>:drafts.length===0?<div className="rvm-empty"><FileText size={30}/><b>No saved office drafts</b><span>Save an unfinished office email to continue later.</span></div>:drafts.map(d=><div className="rvm-scheduled rvm-office-draft" key={d.id}><button type="button" className="rvm-message-row" disabled={sending} onClick={()=>editDraft(d)}><span className="rvm-row-person">{d.recipient||'No recipient'}</span><span className="rvm-row-main"><b>{d.subject||'(No subject)'}</b><span>{d.body}</span></span><span className="rvm-row-date">{new Date(d.updated_at).toLocaleString()}</span></button><button type="button" className="btn" aria-label={'Delete draft: '+(d.subject||'No subject')} disabled={sending||busy} onClick={()=>void removeDraft(d)}><Trash2 size={16}/></button></div>)}
 </>:view==='sent'?sent?<article className="rvm-reading"><button type="button" className="btn" onClick={()=>setSentOpen(null)}><ArrowLeft size={16}/> Back to Sent</button><h3>{sent.subject||'(No subject)'}</h3><MailStatus status={sent.status} label={mailStatus(sent.status)}/><div className="rvm-meta"><b>From: {sent.sender}</b><span>To: {sent.recipient}</span><span>{new Date(sent.created_at).toLocaleString()}</span></div><div className="rvm-message">{sent.body||'Historical or system message — content not retained.'}</div><MailAttachments key={sent.id} message={sent.id} archive shared/></article>:
 <MailHistory rows={history} onRefresh={load} loading={busy} limit={30} title={embedded?'Sent':'Brokerage Sent history'} onOpen={id=>setSentOpen(id)}/>
 :incoming?<article className="rvm-reading"><button type="button" className="btn" onClick={()=>setOpened(null)}><ArrowLeft size={16}/> Back to Inbox</button><h3>{incoming.subject||'(No subject)'}</h3><div className="rvm-meta"><b>From: {incoming.sender}</b><span>To: {incoming.recipient}</span><span>{new Date(incoming.received_at).toLocaleString()}</span></div><div className="rvm-message">{incoming.body}</div>{incoming.attachment_count>0&&<MailAttachments key={incoming.id} message={incoming.id} count={incoming.attachment_count} shared/>}<button type="button" className="btn" disabled={!sender} onClick={()=>{setDraft(null);setTo(incoming.sender.match(/<([^<>]+)>/)?.[1]||incoming.sender);setSubject('Re: '+incoming.subject);setBody('\n\n--- Original message ---\n'+incoming.body);setFiles([]);setView('compose');}}><Reply size={16}/> Reply</button></article>:<>
 <div className="rvms-card-head"><div><h3>{embedded?'Inbox':'Brokerage Inbox'}</h3></div><span className="rvms-caption">{inbox.length} messages</span></div>
 {!inbox.length&&<div className="rvm-empty"><Inbox size={30}/><b>{busy?'Loading inbox…':error?'Shared inbox unavailable':'No incoming office messages'}</b><span>{!busy&&!error?'New office messages will appear here.':''}</span></div>}
 {inbox.map(m=><button key={m.id} type="button" className="rvm-message-row" onClick={()=>setOpened(m.id)}><span className="rvm-row-person">{m.sender}</span><span className="rvm-row-main"><b>{m.subject||'(No subject)'}</b><span>{m.body}</span><small className="rvms-caption">To: {m.recipient}</small></span><span className="rvm-row-date">{new Date(m.received_at).toLocaleString()}</span></button>)}
 </>}
 </section>
 {showDomain&&!embedded&&<ManagedDomain182F onChange={()=>void load()}/>}
 </div>;
}




