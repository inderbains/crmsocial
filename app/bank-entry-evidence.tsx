'use client';
import {useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type Entry={id:string;brokerage_id:string;account_id:string};
type Evidence={id:string;file_name:string;storage_path:string;created_at:string};
export default function BankEntryEvidence({entry,notify}:{entry:Entry;notify:(s:string)=>void}){
 const db=getSupabase()!,[open,setOpen]=useState(false),[rows,setRows]=useState<Evidence[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function load(){const r=await db.from('rv222_bank_evidence').select('id,file_name,storage_path,created_at').eq('ledger_id',entry.id).order('created_at');if(r.error){setError(r.error.message);return}setRows(r.data||[]);setError('')}
 useEffect(()=>{if(open)void load()},[open,entry.id]);
 async function upload(file?:File){if(!file)return;setBusy(true);setError('');try{
  if(!['application/pdf','image/jpeg','image/png'].includes(file.type)||!file.size||file.size>10*1048576)throw Error('Select a PDF, JPEG or PNG up to 10 MB');
  const user=await db.auth.getUser();if(user.error||!user.data.user)throw Error('Sign in again');
  const filename=file.name.slice(0,200),p=entry.brokerage_id+'/'+entry.account_id+'/'+entry.id+'/'+crypto.randomUUID()+'-'+filename.replace(/[^a-zA-Z0-9._-]/g,'_');
  const put=await db.storage.from('rv-bank-evidence').upload(p,file,{contentType:file.type,upsert:false});if(put.error)throw put.error;
  const r=await db.from('rv222_bank_evidence').insert({ledger_id:entry.id,brokerage_id:entry.brokerage_id,account_id:entry.account_id,file_name:filename,storage_path:p,created_by:user.data.user.id});if(r.error)throw Error('Evidence uploaded but could not be registered: '+r.error.message);
  await load();notify('Supporting evidence attached. Ledger amount unchanged.')
 }catch(e){setError((e as Error).message)}finally{setBusy(false)}}
 async function view(row:Evidence){const r=await db.storage.from('rv-bank-evidence').createSignedUrl(row.storage_path,60);if(r.error){setError(r.error.message);return}const a=document.createElement('a');a.href=r.data.signedUrl;a.target='_blank';a.rel='noopener noreferrer';a.click()}
 return <details style={{margin:'8px 0'}} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Supporting receipts / documents</summary>{error&&<p role="alert">{error}</p>}{rows.map(r=><button type="button" key={r.id} className="btn smallbtn" onClick={()=>void view(r)}>{r.file_name}</button>)}<label className="field">Attach evidence (PDF or image)<input type="file" accept="application/pdf,image/png,image/jpeg" disabled={busy} onChange={e=>{void upload(e.target.files?.[0]);e.target.value=''}}/></label><p className="hint">Private brokerage evidence only. Do not upload bank passwords or credentials.</p></details>
}
