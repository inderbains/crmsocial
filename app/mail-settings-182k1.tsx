'use client';
import {useEffect,useState} from 'react';
import {UserRound,Building2,Globe2} from 'lucide-react';
import BrokerageMail from './brokerage-mail-147';
import PersonalEmailSettings from './personal-email-settings-182k2';
import ManagedDomain182F from './managed-domain-182f';
import {getSupabase} from '../lib/supabase';

type Access='loading'|'allowed'|'unavailable'|'error';
type Tab='personal'|'office'|'domain';
export default function MailSettings182K1({sender,notify,onChange,hideBrokerageSettings=false,defaultTab='personal',onOpenPersonal}:{onOpenPersonal?:()=>void;defaultTab?:'personal'|'office';hideBrokerageSettings?:boolean;sender:{email:string;display_name:string};notify:(s:string)=>void;onChange:()=>void}){
 const [access,setAccess]=useState<Access>('loading'),[revision,setRevision]=useState(0),[refreshKey,setRefreshKey]=useState(0),[tab,setTab]=useState<Tab>(defaultTab),[officeVisited,setOfficeVisited]=useState(defaultTab==='office'),[domainVisited,setDomainVisited]=useState(false);
 useEffect(()=>{
  if(hideBrokerageSettings)return;
  let active=true;
  async function check(){
   setAccess('loading');
   try {
    const session=(await getSupabase()?.auth.getSession())?.data.session;
    if(!session)throw new Error('Sign in again');
    const response=await fetch('/api/rv-mail/domains/',{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'});
    if(!active)return;
    if(response.status===403){setAccess('unavailable');return;}
    if(!response.ok)throw new Error('Unable to check brokerage access');
    const result=await response.json();
    if(active)setAccess(result.enabled===true?'allowed':'unavailable');
   }catch{if(active)setAccess('error');}
  }
  void check();return()=>{active=false;};
 },[revision,hideBrokerageSettings]);
 const allowed=!hideBrokerageSettings&&access==='allowed';
 const selected=allowed?tab:'personal';
 function select(next:Tab){setTab(next);if(next==='personal')setRefreshKey(v=>v+1);if(next==='office')setOfficeVisited(true);if(next==='domain')setDomainVisited(true);}
 function senderChanged(){setRefreshKey(v=>v+1);onChange();}
 return <div className="rvms-settings">
  <header className="rvms-heading"><div><h2>Email Settings</h2><p>Manage email addresses and connected domains.</p></div></header>
  <nav className="rvms-tabs" aria-label="Email settings sections">
   <button type="button" aria-current={selected==='personal'?'page':undefined} onClick={()=>select('personal')}><UserRound size={17}/> Personal email</button>
   {allowed&&<><button type="button" aria-current={selected==='office'?'page':undefined} onClick={()=>select('office')}><Building2 size={17}/> Office address</button><button type="button" aria-current={selected==='domain'?'page':undefined} onClick={()=>select('domain')}><Globe2 size={17}/> Custom domain</button></>}
  </nav>
  {!hideBrokerageSettings&&access==='error'&&<div className="rvms-warning">Could not check brokerage access. <button type="button" className="btn" onClick={()=>setRevision(v=>v+1)}>Try again</button></div>}
  <div className="rvms-tabpanel" hidden={selected!=='personal'}>{onOpenPersonal&&<div className="rvms-actions" style={{marginBottom:12}}><button type="button" className="btn" onClick={onOpenPersonal}>Open my personal mailbox</button></div>}<PersonalEmailSettings sender={sender} notify={notify} onChange={onChange} refreshKey={refreshKey}/></div>
  {allowed&&officeVisited&&<div className="rvms-tabpanel" hidden={selected!=='office'}><BrokerageMail notify={notify} showDomain={false} refreshKey={refreshKey} folder="settings" onSettingsChange={senderChanged}/></div>}
  {allowed&&domainVisited&&<div className="rvms-tabpanel" hidden={selected!=='domain'}><ManagedDomain182F onChange={senderChanged}/></div>}
 </div>;
}

