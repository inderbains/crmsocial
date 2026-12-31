'use client';
import {useCallback,useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type Row={id:string;title:string;status:string;nextRole:string|null;myTurn:boolean;canSend:boolean;documentNumber:string;hash:string;documents:string[];delivery:{status:string;recipient:string;created_at:string}|null};
type Result={rows?:Row[];boardEmail?:string;url?:string;status?:string;error?:string};
async function request(dealId?:string,body?:Record<string,unknown>):Promise<Result>{
 const {data}=await getSupabase()!.auth.getSession();
 if(!data.session)throw new Error('Sign in to your workspace first.');
 const response=await fetch('/api/listing-signing/'+(dealId?'?deal='+encodeURIComponent(dealId):''),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const result=await response.json();if(!response.ok)throw new Error(result.error||'Listing signing unavailable');return result;
}
export async function listingTurnToken(id:string):Promise<string>{
 const result=await getSupabase()!.functions.invoke('signvolt',{body:{action:'open_internal',envelope_id:id}});
 if(result.error||typeof result.data?.token!=='string'){let message='Your signing turn is unavailable.';try{message=(await result.error?.context?.json()).error||message}catch{}throw new Error(message)}
 return result.data.token;
}
export function goToListingTurn(token:string){window.location.assign('/sign/#token='+encodeURIComponent(token))}
function message(e:unknown){return e instanceof Error?e.message:'The request could not be completed.'}
function progress(r:Row){if(r.status==='Completed')return r.delivery?.status==='accepted'?'Board email accepted':'Fully signed · ready for board review';if(r.status==='Sent')return r.nextRole==='client'?'Waiting for seller / client':r.nextRole==='realtor'?'Waiting for Realtor signature':r.nextRole==='broker'?'Waiting for managing broker signature':'Finalizing';return r.status}
export default function ListingSigningPanel({dealId,office=false}:{dealId?:string;office?:boolean}){
 const [rows,setRows]=useState<Row[]>([]),[savedEmail,setSavedEmail]=useState(''),[email,setEmail]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(''),[notice,setNotice]=useState(''),[review,setReview]=useState<{row:Row;url:string;destination:string}|null>(null),[confirmed,setConfirmed]=useState(false);
 const refresh=useCallback(async()=>{try{const result=await request(dealId);setRows(result.rows||[]);setSavedEmail(result.boardEmail||'');setError('')}catch(e){setError(message(e))}},[dealId]);
 useEffect(()=>{void refresh();const timer=setInterval(()=>void refresh(),30000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[refresh]);
 const sign=async(id:string)=>{setBusy(id);setError('');try{goToListingTurn(await listingTurnToken(id))}catch(e){setError(message(e));setBusy('')}};
 const configure=async()=>{setBusy('configure');setError('');try{const result=await request(undefined,{action:'configure',email});setSavedEmail(result.boardEmail||'');setEmail('');setReview(null);setNotice('Board email saved.')}catch(e){setError(message(e))}finally{setBusy('')}};
 const inspect=async(row:Row)=>{setBusy(row.id);setError('');setConfirmed(false);try{const result=await request(undefined,{action:'preview',envelopeId:row.id});if(!result.url)throw new Error('Signed PDF unavailable');setReview({row,url:result.url,destination:savedEmail})}catch(e){setError(message(e))}finally{setBusy('')}};
 const send=async()=>{if(!review||!confirmed||savedEmail!==review.destination)return;setBusy('send');setError('');try{const result=await request(undefined,{action:'send',envelopeId:review.row.id,confirm:true,hash:review.row.hash,destination:review.destination});if(result.status!=='accepted')throw new Error('Email acceptance not confirmed');setNotice('Board email accepted by the mail provider. The signed PDF is retained in Transactions. Board processing is not yet confirmed.');setReview(null);await refresh()}catch(e){setError(message(e));await refresh()}finally{setBusy('')}};
 if(!office&&!rows.length&&!error)return null;
 return <section className="panel" id={office?'rv-board-submissions':undefined} style={{margin:'16px 0',scrollMarginTop:90}} aria-label={office?'Listing signing and board submissions':'Listing signing progress'}>
 <div className="headrow"><div><h2>{office?'Listing signing & board submissions':'Listing signing progress'}</h2><p className="hint">{office?'Review and sign assigned listings. Submit completed, authorized listing PDFs using the brokerage mailbox.':'Seller / client → Realtor → managing broker → board submission'}</p></div><button type="button" className="btn smallbtn" onClick={()=>void refresh()}>Refresh</button></div>
 {office&&<form className="field" onSubmit={e=>{e.preventDefault();void configure()}}><label htmlFor="rv-board-email">Authorized board submission email</label><div className="actions" style={{flexWrap:'wrap'}}><input id="rv-board-email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder={savedEmail||'Enter the board’s authorized email'} style={{flex:1,minWidth:180}}/><button type="submit" className="btn" disabled={!!busy||!email.trim()}>Save email</button></div>{savedEmail&&<p className="hint">Current destination: {savedEmail}</p>}</form>}
 {error&&<p className="notice" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
 {!rows.length&&office&&<p className="hint">No listings currently require your signature or board review.</p>}
 {rows.map(row=><div key={row.id} className="draftrow" style={{alignItems:'center',flexWrap:'wrap'}}><div><b>{row.title}</b><p className="hint">{progress(row)}{row.documentNumber?' · '+row.documentNumber:''}</p>{row.delivery&&<p className="hint">Board email: {row.delivery.status} · {row.delivery.recipient}</p>}</div><div className="actions">{row.myTurn&&<button type="button" className="btn primary" disabled={!!busy} onClick={()=>void sign(row.id)}>Review &amp; sign</button>}{office&&row.canSend&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void inspect(row)}>{row.delivery?'Review signed PDF':'Review & send to board'}</button>}</div></div>)}
 {office&&review&&<div className="panel" style={{marginTop:16}}><h3>Review signed listing package</h3><p>{review.row.title}</p><p className="hint">Only the selected signed kit is included. Review its contents before sharing it externally.</p><a className="btn" href={review.url} target="_blank" rel="noopener noreferrer">Open completed PDF ↗</a><ul>{review.row.documents.map((name,i)=><li key={i}>{name}</li>)}</ul>
 {review.row.delivery&&review.row.delivery.status!=='not started'?<p className="hint">An email attempt is already recorded. Check your brokerage Sent history; RealVolt will not send another copy automatically.</p>:!review.destination?<p className="notice">Configure the authorized board email first.</p>:<><label style={{display:'flex',gap:10,alignItems:'flex-start',margin:'12px 0'}}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed the complete signed PDF and authorize sending these documents to {review.destination}.</label><button type="button" className="btn primary" disabled={!confirmed||!!busy||savedEmail!==review.destination} onClick={()=>void send()}>{busy==='send'?'Sending…':'Send to board'}</button></>}
 <button type="button" className="btn" style={{marginLeft:8}} disabled={!!busy} onClick={()=>{setReview(null);setConfirmed(false)}}>Close review</button></div>}
 </section>
}
