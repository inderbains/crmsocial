'use client';
import {useEffect,useState} from 'react';
import BrokerageMail from './brokerage-mail-147';
import {getSupabase} from '../lib/supabase';

type Access = 'loading'|'allowed'|'unavailable'|'error';
export default function MailSettings182K1({sender,notify}:{sender:{email:string;display_name:string};notify:(s:string)=>void}) {
 const [access,setAccess]=useState<Access>('loading');
 const [revision,setRevision]=useState(0);
 const [officeOpen,setOfficeOpen]=useState(false);
 useEffect(()=>{
  let active=true;
  async function check(){
   setAccess('loading');
   try {
    const session=(await getSupabase()?.auth.getSession())?.data.session;
    if(!session) throw new Error('Sign in again');
    const response=await fetch('/api/rv-mail/domains/',{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'});
    if(!active)return;
    if(response.status===403){setAccess('unavailable');return;}
    if(!response.ok)throw new Error('Unable to check brokerage access');
    const result=await response.json();
    if(active)setAccess(result.enabled===true?'allowed':'unavailable');
   }catch{if(active)setAccess('error');}
  }
  void check();return()=>{active=false;};
 },[revision]);
 return <div className="rvm-form">
  <div className="rvm-title"><h3>Email Settings</h3></div>
  <section className="rvm-options">
   <h3>My personal email</h3>
   <label className="rvm-field"><span>Display name</span><input readOnly value={sender.display_name}/></label>
   <label className="rvm-field"><span>Assigned email address</span><input readOnly value={sender.email}/></label>
   <p className="rvm-subtle">Your personal mailbox and office correspondence remain separate. Personal custom domains are not enabled in this release. Email signatures can be edited in Compose under Templates &amp; email signature.</p>
  </section>
  <section className="rvm-options">
   <h3>Brokerage email &amp; custom domain</h3>
   {access==='loading'?<p>Checking brokerage access…</p>:access==='allowed'?<><p>Manage your shared office mailbox and verify a business domain. These settings do not change your personal sender.</p><button className="btn" type="button" aria-expanded={officeOpen} onClick={()=>setOfficeOpen(v=>!v)}>{officeOpen?'Close brokerage settings':'Open brokerage settings'}</button></>:<><p className="rvm-subtle">{access==='error'?'Could not check brokerage permissions.':'Brokerage settings require an authorized brokerage administrator account.'}</p><button type="button" className="btn" onClick={()=>setRevision(v=>v+1)}>Check access again</button></>}
  </section>
  {access==='allowed'&&officeOpen&&<BrokerageMail notify={notify}/>}
 </div>;
}
