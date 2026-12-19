'use client';
import {useEffect, useRef, useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {UserRoundPlus, X, Search, LockKeyhole, Trash2} from 'lucide-react';
import {normalizeSigner, type SavedSigner} from '../lib/rv-signvolt-contacts-206';
import './signvolt-signer-dialog.css';

export default function SignerDialog({db,userId,initial,existingEmails,onSave,onClose}:{
  db:SupabaseClient; userId:string; initial?:SavedSigner; existingEmails:string[];
  onSave:(signer:SavedSigner)=>void; onClose:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [name,setName]=useState(initial?.name||''),[email,setEmail]=useState(initial?.email||'');
  const [contacts,setContacts]=useState<SavedSigner[]>([]),[search,setSearch]=useState('');
  const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const operation=useRef(false);
  useEffect(()=>{
    const el=dialog.current;
    el?.showModal();
    return ()=>{el?.close()};
  },[]);
  useEffect(()=>{
    let current=true;
    async function read(){
      setLoading(true);setError('');
      const all:SavedSigner[]=[];
      try{
        for(let offset=0;;offset+=1000){
          const result=await db.from('rv_signer_contacts').select('name,email').eq('user_id',userId)
            .order('updated_at',{ascending:false}).order('email').range(offset,offset+999);
          if(result.error)throw new Error(result.error.message);
          all.push(...result.data);
          if(result.data.length<1000)break;
        }
        if(current)setContacts(all);
      }catch{if(current)setError('Saved signers could not be loaded. Check the connection and try again.')}
      finally{if(current)setLoading(false)}
    }
    void read();
    return()=>{current=false};
  },[db,userId]);
  const matches=contacts.filter(c=>(c.name+' '+c.email).toLowerCase().includes(search.trim().toLowerCase()));
  async function save(){
    if(operation.current)return;
    setError('');
    try{
      const signer=normalizeSigner(name,email);
      if(existingEmails.some(e=>e.trim().toLowerCase()===signer.email))throw new Error('This email is already assigned to this signing request.');
      operation.current=true;setBusy(true);
      const result=await db.from('rv_signer_contacts').upsert({user_id:userId,...signer,updated_at:new Date().toISOString()},{onConflict:'user_id,email'});
      if(result.error)throw new Error('Could not save this signer to your private address book. Please try again.');
      onSave(signer);
    }catch(e){setError((e as Error).message)}
    finally{operation.current=false;setBusy(false)}
  }
  async function forget(contact:SavedSigner){
    if(operation.current||!confirm('Remove '+contact.name+' from your saved signers? Existing requests will not change.'))return;
    operation.current=true;setBusy(true);setError('');
    try{
      const result=await db.from('rv_signer_contacts').delete().eq('user_id',userId).eq('email',contact.email);
      if(result.error)throw new Error('Could not remove this saved signer.');
      setContacts(items=>items.filter(c=>c.email!==contact.email));
    }catch(e){setError((e as Error).message)}
    finally{operation.current=false;setBusy(false)}
  }
  return <dialog ref={dialog} className="sv206-signer-dialog" aria-labelledby="sv206-dialog-title" onCancel={e=>{e.preventDefault();if(!operation.current)onClose()}}>
    <form onSubmit={e=>{e.preventDefault();void save()}}>
      <div className="sv206-dialog-header">
        <div className="sv206-dialog-icon"><UserRoundPlus size={24}/></div>
        <div><h2 id="sv206-dialog-title">{initial?'Edit signer':'Add signer'}</h2><p>Choose a saved signer or enter their details.</p></div>
        <button className="sv206-close" type="button" aria-label="Close" disabled={busy} onClick={onClose}><X size={21}/></button>
      </div>
      <div className="sv206-dialog-body">
        <div className="field"><label htmlFor="sv206-name">Full name</label><input id="sv206-name" autoFocus required maxLength={150} value={name} onChange={e=>setName(e.target.value)} placeholder="First and last name"/></div>
        <div className="field"><label htmlFor="sv206-email">Email address</label><input id="sv206-email" type="email" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></div>
        <div className="sv206-privacy"><LockKeyhole size={16}/><span>Saved to your profile only. Never shared with other agents or your brokerage.</span></div>
        <div className="sv206-contact-heading"><h3>My saved signers</h3><span>{contacts.length}</span></div>
        <div className="sv206-search"><Search size={17}/><input aria-label="Search my saved signers" placeholder="Search name or email" value={search} onChange={e=>setSearch(e.target.value)}/></div>
        <div className="sv206-contact-list">
          {loading?<p>Loading saved signers…</p>:matches.length?matches.map(c=><div key={c.email} className="sv206-contact-row">
            <button type="button" className="sv206-contact-select" disabled={busy} onClick={()=>{setName(c.name);setEmail(c.email);setError('')}}><span className="sv206-avatar">{c.name.slice(0,1).toUpperCase()}</span><span><strong>{c.name}</strong><small>{c.email}</small></span></button>
            <button type="button" className="sv206-close" aria-label={'Remove saved signer '+c.name} disabled={busy} onClick={()=>void forget(c)}><Trash2 size={16}/></button>
          </div>):<p>{search?'No matching signers.':'Signers you add will appear here.'}</p>}
        </div>
        {error&&<p className="sv206-dialog-error" role="alert">{error}</p>}
      </div>
      <div className="sv206-dialog-footer"><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn primary" disabled={busy}>{busy?'Saving…':initial?'Save changes':'Add & save signer'}</button></div>
    </form>
  </dialog>;
}
