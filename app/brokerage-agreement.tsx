'use client';
import {useCallback,useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
import styles from './brokerage-agreement.module.css';

export type AgreementOffer={
 id:string;version:number;profile_id:string;document_text:string;clauses:string;published_at:string;
 acceptance:{signer_name:string;signer_email:string;accepted_at:string;consent:string}|null
};
export const AGREEMENT_CONSENT='I have read and agree to this brokerage agreement. My typed name records my electronic acceptance.';
const DEFAULT_CLAUSES='Membership: I confirm that I wish to join the identified brokerage and have reviewed the commission allocation and monthly fees stated above.\n\nBilling: The above collection method is recorded for the membership. This acceptance does not collect payment or establish a recurring card authorization; any separate payment setup is completed independently.\n\nChanges: A revised agreement can be issued for review and acceptance. Previously accepted versions are retained. Separate required brokerage, regulatory or employment/contractor documents must be completed independently.';
function readable(e:unknown){return typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Agreement service unavailable. Refresh and try again.'}

export function AgreementReader({offer}:{offer:AgreementOffer}){
 return <section className={styles.reader} aria-label={'Brokerage agreement version '+offer.version}>
  <div className={styles.readerHeader}><strong>Brokerage membership agreement · Version {offer.version}</strong><small>Scroll to review the complete agreement.</small></div>
  <div className={styles.document} role="region" aria-label="Full brokerage agreement" tabIndex={0}>{offer.document_text}</div>
 </section>;
}
export function AgreementConsent({checked,onChange,disabled=false}:{checked:boolean;onChange:(checked:boolean)=>void;disabled?:boolean}){
 return <label className={styles.consent}><input type="checkbox" required checked={checked} disabled={disabled} onChange={e=>onChange(e.target.checked)}/><span>{AGREEMENT_CONSENT}</span></label>;
}
function printAgreement(offer:AgreementOffer){
 if(!offer.acceptance)return;
 const popup=window.open('','_blank','width=850,height=900');
 if(!popup)throw new Error('Allow pop-ups to print the agreement.');
 popup.opener=null;
 const doc=popup.document;doc.title='RealVolt agreement '+offer.id;
 doc.documentElement.lang='en';
 const style=doc.createElement('style');style.textContent='body{font:14px/1.65 Arial,sans-serif;color:#1b392d;max-width:700px;margin:36px auto;padding:18px}h1{font-size:24px}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere}button{padding:12px 18px}@media print{button{display:none}body{max-width:none;margin:0;padding:0}}';doc.head.append(style);
 const button=doc.createElement('button');button.textContent='Print / Save as PDF';button.onclick=()=>popup.print();doc.body.append(button);
 const title=doc.createElement('h1');title.textContent='RealVolt · Accepted brokerage agreement';doc.body.append(title);
 const meta=doc.createElement('p');meta.textContent='Agreement ID: '+offer.id+' · Version '+offer.version+' · Issued '+offer.published_at;doc.body.append(meta);
 const pre=doc.createElement('pre');pre.textContent=offer.document_text;doc.body.append(pre);
 const proof=doc.createElement('pre');proof.textContent=['ELECTRONIC ACCEPTANCE RECORD','Signer: '+offer.acceptance.signer_name,'Verified email: '+offer.acceptance.signer_email,'Accepted at (ISO timestamp): '+offer.acceptance.accepted_at,offer.acceptance.consent].join('\n');doc.body.append(proof);
 popup.focus();
}
export default function BrokerageAgreementPanel({profileId,status,admin=false,notify}:{profileId:string;status:string;admin?:boolean;notify:(message:string)=>void}){
 const db=getSupabase();
 const [welcome,setWelcome]=useState<{id:string;status:string}|null>(null),[welcomeBusy,setWelcomeBusy]=useState(false);
 const [rows,setRows]=useState<AgreementOffer[]>([]),[selectedId,setSelectedId]=useState(''),[clauses,setClauses]=useState(DEFAULT_CLAUSES),[name,setName]=useState(''),[agree,setAgree]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setError('');setAgree(false);
  try{if(!db)throw new Error('Sign in first.');const r=await db.rpc('rv_agreements_list_187',{p_profile:profileId});if(r.error)throw r.error;
   const w=await db.rpc('rv188_welcome_status',{p_profile:profileId});setWelcome(w.error?null:w.data);
   const next=(r.data||[]) as AgreementOffer[];setRows(next);setSelectedId(next[0]?.id||'');setClauses(next[0]?.clauses||DEFAULT_CLAUSES);
  }catch(e){setError(readable(e));setRows([]);setSelectedId('');}finally{setLoading(false)}
 },[db,profileId]);
 useEffect(()=>{void load()},[load]);
 const latest=rows[0],selected=rows.find(o=>o.id===selectedId)||latest;
 async function sendQueued(){if(!db||!welcome||welcome.status!=='queued'||welcomeBusy)return;setWelcomeBusy(true);try{const s=(await db.auth.getSession()).data.session;if(!s)throw new Error('Sign in first.');const r=await fetch('/api/rv-mail/onboarding/',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+s.access_token},body:JSON.stringify({offerId:welcome.id})});if(!r.ok)throw new Error('Welcome email not confirmed; check Brokerage Sent.');await load();}catch(e){setError(readable(e));}finally{setWelcomeBusy(false)}}
 const canPublish=admin&&(status==='Invited'||status==='Active');
 const canAccept=!admin&&status==='Active'&&!!latest&&!latest.acceptance&&selected?.id===latest.id;
 async function publish(){
  if(!canPublish||!db||!clauses.trim()||busy)return;
  setBusy(true);setError('');
  try{const r=await db.rpc('rv_agreement_publish_187',{p_profile:profileId,p_clauses:clauses,p_expected_version:latest?.version||0});if(r.error)throw r.error;
   notify('Agreement version published for agent review.');await load();
  }catch(e){setError(readable(e))}finally{setBusy(false)}
 }
 async function accept(){
  if(!canAccept||!db||!latest||!agree||!name.trim()||busy)return;
  setBusy(true);setError('');
  try{const r=await db.rpc('rv_agreement_accept_187',{p_profile:profileId,p_agreement:latest.id,p_name:name.trim(),p_agreed:agree});if(r.error)throw r.error;
   setAgree(false);setName('');notify('Agreement acceptance recorded.');await load();
  }catch(e){setAgree(false);setError(readable(e))}finally{setBusy(false)}
 }
 return <section className="panel" style={{marginTop:16}}>
  <div className="sectionhead"><div><h2>Brokerage agreements</h2><p>{admin?'Publish a new version without altering previously accepted copies.':'Review the latest agreement and access your accepted copies.'}</p></div><button type="button" className="btn" disabled={busy||loading} onClick={()=>void load()}>Refresh</button></div>
  {welcome&&<div className={styles.row}><div><strong>Welcome email</strong><p>{welcome.status==='accepted'?'Accepted by email provider · agreement attached':welcome.status==='queued'?'Queued for delivery':welcome.status==='processing'?'Sending…':'Delivery requires review in Brokerage Sent; not automatically resent.'}</p></div>{welcome.status==='queued'&&<button type="button" className="btn" disabled={welcomeBusy} onClick={()=>void sendQueued()}>Send queued welcome</button>}</div>}
  {loading&&<p role="status">Loading agreements…</p>}{error&&<p role="alert" className="notice">{error}</p>}
  {!loading&&!error&&!rows.length&&<p>No electronic agreement recorded. Existing memberships are not retroactively marked as agreed.</p>}
  {rows.map((o,i)=><div className={styles.row} key={o.id}><div><strong>Version {o.version} · {o.acceptance?'Accepted':i===0?'Awaiting acceptance':'Superseded'}</strong><p>{o.acceptance?'Accepted '+new Date(o.acceptance.accepted_at).toLocaleString('en-CA'):'Published '+new Date(o.published_at).toLocaleString('en-CA')}</p></div><div className="actions"><button type="button" className="btn" aria-pressed={selected?.id===o.id} onClick={()=>{setSelectedId(o.id);setAgree(false)}}>View</button>{o.acceptance&&<button type="button" className="btn" onClick={()=>{try{printAgreement(o)}catch(e){setError(readable(e))}}}>Print / Save PDF</button>}</div></div>)}
  {selected&&<div style={{marginTop:16}}><AgreementReader offer={selected}/>{selected.acceptance&&<p>Electronically accepted by {selected.acceptance.signer_name} ({selected.acceptance.signer_email}) · {new Date(selected.acceptance.accepted_at).toLocaleString('en-CA')} · Agreement ID: {selected.id}</p>}</div>}
  {canAccept&&<div className={styles.editor} style={{marginTop:16}}><label>Full name for electronic acceptance<input value={name} maxLength={150} required onChange={e=>{setName(e.target.value);setAgree(false)}}/></label><AgreementConsent checked={agree} onChange={setAgree} disabled={busy}/><button type="button" className="btn primary" disabled={!agree||!name.trim()||busy||loading} onClick={()=>void accept()}>Agree and record acceptance</button></div>}
  {canPublish&&!loading&&!error&&<div className={styles.editor} style={{marginTop:20}}><h3>{latest?'Publish an amended agreement':'Prepare the agent agreement'}</h3><p>The agent’s current saved commission split, fees, GST, collection method and start date will be included automatically. Edit the agreement wording below. Use brokerage-approved wording.</p><label>Agreement clauses<textarea aria-label="Agreement clauses" value={clauses} maxLength={12000} required onChange={e=>setClauses(e.target.value)}/></label><p>Publishing creates a new offer requiring agent acceptance. It does not change the financial plan, initiate payment, or replace required separate signed documents.</p><button type="button" className="btn primary" disabled={busy||!clauses.trim()} onClick={()=>void publish()}>Publish version {(latest?.version||0)+1}</button></div>}
 </section>;
}
