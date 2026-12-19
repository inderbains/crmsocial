'use client';
import {useEffect, useRef, useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {UserRoundPlus, X} from 'lucide-react';
import {findSavedSigners, normalizeSigner, type SavedSigner} from '../lib/rv-signvolt-contacts-206';
import './signvolt-signer-dialog.css';

export default function SignerDialog({db,userId,initial,existingEmails,onSave,onClose}:{
  db:SupabaseClient; userId:string; initial?:SavedSigner; existingEmails:string[];
  onSave:(signer:SavedSigner)=>void; onClose:()=>void;
}){
  const dialog=useRef<HTMLDialogElement>(null),emailInput=useRef<HTMLInputElement>(null);
  const [name,setName]=useState(initial?.name||''),[email,setEmail]=useState(initial?.email||'');
  const [contacts,setContacts]=useState<SavedSigner[]>([]);
  const [suggesting,setSuggesting]=useState(false),[highlighted,setHighlighted]=useState(-1);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const operation=useRef(false);
  useEffect(()=>{
    const el=dialog.current;
    el?.showModal();
    return ()=>{el?.close()};
  },[]);
  useEffect(()=>{
    let current=true;
    setContacts([]);
    async function read(){
      const all:SavedSigner[]=[];
      try{
        for(let offset=0;;offset+=1000){
          const result=await db.from('rv_signer_contacts').select('name,email').eq('user_id',userId)
            .order('updated_at',{ascending:false}).order('email').range(offset,offset+999);
          if(!current)return;
          if(result.error)throw new Error(result.error.message);
          all.push(...result.data);
          if(result.data.length<1000)break;
        }
        if(current)setContacts(all);
      }catch{if(current)setError('Saved suggestions unavailable. Enter the signer’s details manually.')}
    }
    void read();
    return()=>{current=false};
  },[db,userId]);
  const matches=findSavedSigners(contacts,name,existingEmails);
  const showMatches=suggesting&&matches.length>0&&!busy;
  const activeIndex=highlighted>=0&&highlighted<matches.length?highlighted:-1;

  function choose(contact:SavedSigner){
    setName(contact.name);setEmail(contact.email);setSuggesting(false);setHighlighted(-1);setError('');
    emailInput.current?.focus();
  }
  async function save(){
    if(operation.current)return;
    setError('');
    try{
      const signer=normalizeSigner(name,email);
      if(existingEmails.some(e=>e.trim().toLowerCase()===signer.email))throw new Error('This email is already assigned to this signing request.');
      operation.current=true;setBusy(true);setSuggesting(false);
      const result=await db.from('rv_signer_contacts').upsert({user_id:userId,...signer,updated_at:new Date().toISOString()},{onConflict:'user_id,email'});
      if(result.error)throw new Error('Could not save this signer to your private address book. Please try again.');
      onSave(signer);
    }catch(e){setError((e as Error).message)}
    finally{operation.current=false;setBusy(false)}
  }
  return <dialog ref={dialog} className="sv206-signer-dialog" aria-labelledby="sv206-dialog-title" onCancel={e=>{e.preventDefault();if(!operation.current)onClose()}}>
    <form onSubmit={e=>{e.preventDefault();void save()}}>
      <div className="sv206-dialog-header">
        <div className="sv206-dialog-icon"><UserRoundPlus size={24}/></div>
        <h2 id="sv206-dialog-title">{initial?'Edit signer':'Add signer'}</h2>
        <button className="sv206-close" type="button" aria-label="Close" disabled={busy} onClick={onClose}><X size={21}/></button>
      </div>
      <div className="sv206-dialog-body">
        <div className="field">
          <label htmlFor="sv206-name">Full name</label>
          <input id="sv206-name" role="combobox" aria-autocomplete="list" aria-expanded={showMatches}
            aria-controls={showMatches?'sv206-name-options':undefined}
            aria-activedescendant={showMatches&&activeIndex>=0?'sv206-name-option-'+activeIndex:undefined}
            autoFocus autoComplete="off" required maxLength={150} value={name} disabled={busy}
            onChange={e=>{setName(e.target.value);setSuggesting(true);setHighlighted(-1)}}
            onBlur={()=>{setSuggesting(false);setHighlighted(-1)}}
            onKeyDown={e=>{
              if(e.nativeEvent.isComposing)return;
              if(e.key==='Escape'&&showMatches){e.preventDefault();e.stopPropagation();setSuggesting(false);setHighlighted(-1)}
              else if(matches.length&&(e.key==='ArrowDown'||e.key==='ArrowUp')){
                e.preventDefault();setSuggesting(true);
                const next=e.key==='ArrowDown'?(activeIndex+1)%matches.length:(activeIndex<=0?matches.length-1:activeIndex-1);
                setHighlighted(next);
                requestAnimationFrame(()=>document.getElementById('sv206-name-option-'+next)?.scrollIntoView({block:'nearest'}));
              }else if(e.key==='Enter'&&showMatches&&activeIndex>=0){e.preventDefault();choose(matches[activeIndex])}
            }}
            placeholder="First and last name"/>
          {showMatches&&<div id="sv206-name-options" className="sv206-name-options" role="listbox" aria-label="Matching saved signers">
            {matches.map((contact,i)=><button key={contact.email} id={'sv206-name-option-'+i} role="option" type="button" aria-selected={i===activeIndex} tabIndex={-1}
              className={'sv206-contact-select'+(i===activeIndex?' sv206-contact-active':'')}
              onPointerDown={e=>e.preventDefault()} onClick={()=>choose(contact)}>
              <span className="sv206-avatar" aria-hidden="true">{contact.name.slice(0,1).toUpperCase()}</span><span><strong>{contact.name}</strong><small>{contact.email}</small></span>
            </button>)}
          </div>}
        </div>
        <div className="field"><label htmlFor="sv206-email">Email address</label><input ref={emailInput} id="sv206-email" type="email" autoComplete="off" required maxLength={254} value={email} disabled={busy} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/></div>
        {error&&<p className="sv206-dialog-error" role="alert">{error}</p>}
      </div>
      <div className="sv206-dialog-footer"><button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button><button className="btn primary" disabled={busy}>{busy?'Saving…':initial?'Save changes':'Add signer'}</button></div>
    </form>
  </dialog>;
}
