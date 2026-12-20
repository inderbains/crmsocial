'use client';
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../lib/supabase';
import styles from './ClosingReview.module.css';
import {closingDocumentReview} from '../supabase/functions/_shared/closing-packet-217.mjs';

type Side='buyer'|'seller';
type Doc={id:string;name:string;path:string};
type Requirement={document_id:string;verified:boolean;label:string};
type Attachment={filename:string;content:string};
type AttachmentInfo={filename:string;bytes:number;document_id?:string};
type Preview={email_brand?:{name:string;address:string[];color:string;logo:string;mime:string};subject?:string;sender?:string;reply_to?:string;text?:string;attachment_info?:AttachmentInfo[];total_attachment_bytes?:number;attachment_limit_bytes?:number;opposing_lawyer_missing?:string[];recipient:{name:string;email:string;side:Side};attachments:Attachment[];cir:string;letter:string;preview_hash:string;additional_files:number};
type Reviewed={side:Side;data:Preview;ids:string[];status:'ready'|'accepted'|'unconfirmed';message?:string};
const sideLabel=(s:Side)=>s==='buyer'?'Buyer’s lawyer':'Seller’s lawyer';
const formatBytes=(n:number)=>n>=1048576?(n/1048576).toFixed(2)+' MB':Math.max(1,Math.ceil(n/1024))+' KB';

export default function ClosingPanel({dealId,agentName,docs,notify,onSaved,onDeliveryAccepted,onDeliveryAttempted}:{dealId:string;agentName?:string;docs:Doc[];notify:(s:string)=>void;onSaved?:()=>Promise<void>;onDeliveryAccepted?:()=>void;onDeliveryAttempted?:()=>void}){
 const [side,setSide]=useState<Side|'both'>('seller'),[instructions,setInstructions]=useState(''),[selections,setSelections]=useState<Record<Side,string[]>>({buyer:[],seller:[]});
 const [packets,setPackets]=useState<Reviewed[]>([]),[active,setActive]=useState<Side>('seller'),[busy,setBusy]=useState(false),[requirements,setRequirements]=useState<Requirement[]>([]),[verificationError,setVerificationError]=useState(''),[checking,setChecking]=useState(true),[error,setError]=useState('');
 const [confirmations,setConfirmations]=useState<Record<Side,boolean>>({buyer:false,seller:false}),[search,setSearch]=useState('');
 const [previewDoc,setPreviewDoc]=useState<{name:string;url:string}|null>(null);
 const previewBlob=useRef<string|null>(null),previewSequence=useRef(0);
 function clearDocumentPreview(){previewSequence.current++;if(previewBlob.current){URL.revokeObjectURL(previewBlob.current);previewBlob.current=null}setPreviewDoc(null)}
 useEffect(()=>()=>{if(previewBlob.current)URL.revokeObjectURL(previewBlob.current)},[]);
 const dialog=useRef<HTMLDialogElement>(null),reviewButton=useRef<HTMLButtonElement>(null),inFlight=useRef(false);
 const db=getSupabase()!;
 const chosen:Side[]=side==='both'?['seller','buyer']:[side];
 useEffect(()=>{
  let live=true;setChecking(true);setRequirements([]);setSelections({buyer:[],seller:[]});setConfirmations({buyer:false,seller:false});setVerificationError('');
  void db.from('deal_requirements').select('document_id,verified,label').eq('deal_id',dealId).not('document_id','is',null).then(({data,error})=>{
   if(!live)return;setChecking(false);
   if(error){setVerificationError('Unable to verify approved documents: '+error.message);return}
   setRequirements((data||[]) as Requirement[]);
  });return()=>{live=false};
 },[db,dealId]);
 const documents=docs.map(doc=>({...doc,...closingDocumentReview(doc,requirements.filter(r=>String(r.document_id)===doc.id))}));
 const allowed=documents.filter(d=>d.kind&&!d.generated);
 const selectedIds=(recipient:Side)=>selections[recipient].filter(id=>allowed.some(d=>d.id===id));
 const needsConfirmation=(recipient:Side)=>allowed.some(d=>d.needsConfirmation&&selectedIds(recipient).includes(d.id));
 const visible=documents.filter(d=>d.name.toLowerCase().includes(search.toLowerCase().trim()));
 function toggle(recipient:Side,id:string,checked:boolean){setSelections(previous=>({...previous,[recipient]:checked?[...previous[recipient],id]:previous[recipient].filter(value=>value!==id)}));setConfirmations(previous=>({...previous,[recipient]:false}));}

 async function invoke(action:'preview'|'send',recipient:Side,ids:string[],hash?:string){
  const {data,error}=await db.functions.invoke('closing-packet',{body:{action,deal_id:dealId,side:recipient,instructions,document_ids:ids,confirmed_document_ids:confirmations[recipient]?ids:[],preview_hash:hash}});
  if(error){let message=error.message;try{const detail=await error.context?.json();if(detail?.error)message=detail.error}catch{}const status=(error.context as Response|undefined)?.status;
   if(status===404&&message===error.message)message='Closing service unavailable. Check the deployed function.';
   throw new Error(message)}
  if(!data||data.error)throw new Error(data?.error||'No response from closing-packet');
  return data;
 }
 async function review(){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const reviewed:Reviewed[]=await Promise.all(chosen.map(async recipient=>{const ids=selectedIds(recipient);try{const data=await invoke('preview',recipient,ids) as Preview;return {side:recipient,data,ids,status:'ready'} as Reviewed}catch(e){throw new Error(sideLabel(recipient)+': '+(e as Error).message)}}));
   setPackets(reviewed);setActive(reviewed[0].side);dialog.current?.showModal();
  }catch(e){setError((e as Error).message)}finally{setBusy(false);inFlight.current=false}
 }
 function close(){if(inFlight.current)return;dialog.current?.close();clearDocumentPreview();setPackets([]);reviewButton.current?.focus()}
 async function send(){
  if(inFlight.current||packets.some(p=>p.status!=='ready'))return;
  inFlight.current=true;setBusy(true);setError('');const results:Reviewed[]=[];
  try{
   for(const packet of packets){
    try{const response=await invoke('send',packet.side,packet.ids,packet.data.preview_hash);if(response.status!=='accepted')throw new Error('Email acceptance not confirmed');
     results.push({...packet,status:'accepted',message:response.archive_warning|| (response.duplicate?'Already accepted; no duplicate email sent.':'Accepted by email provider.')});
    }catch(e){results.push({...packet,status:'unconfirmed',message:(e as Error).message+' Check transaction and Sent history before retrying.'})}
    setPackets([...results,...packets.slice(results.length)]);
   }
   const accepted=results.filter(p=>p.status==='accepted').length;
   if(accepted)onDeliveryAccepted?.();
   const failure=results.find(p=>p.status==='unconfirmed');if(failure){clearDocumentPreview();setActive(failure.side);dialog.current?.scrollTo({top:0,behavior:'smooth'});}else notify('All reviewed emails accepted by provider.');
  }finally{
   setBusy(false);inFlight.current=false;onDeliveryAttempted?.();
  }
 }
 async function openAttachment(info:AttachmentInfo,packet:Reviewed){
  clearDocumentPreview();const sequence=previewSequence.current;setError('');
  try{
   if(info.document_id){const doc=docs.find(d=>d.id===info.document_id);if(!doc)throw Error('Supporting document no longer available.');const r=await db.storage.from('transaction-files').createSignedUrl(doc.path,120);if(r.error)throw r.error;if(sequence===previewSequence.current)setPreviewDoc({name:info.filename,url:r.data.signedUrl});return}
   const generated=packet.data.attachments.find(a=>a.filename===info.filename);if(!generated)throw Error('Attachment unavailable');
   const bytes=Uint8Array.from(atob(generated.content),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));if(sequence!==previewSequence.current){URL.revokeObjectURL(url);return}previewBlob.current=url;setPreviewDoc({name:info.filename,url});
  }catch(e){if(sequence===previewSequence.current)setError((e as Error).message)}
 }
 const shown=packets.find(p=>p.side===active);
 const finished=packets.length>0&&packets.every(p=>p.status!=='ready');
 async function finish(){close();if(packets.some(p=>p.status==='accepted'))try{await onSaved?.()}catch(e){notify('Email results are recorded; refresh documents: '+(e as Error).message)}}
 return <section className="panel" style={{marginTop:25}}>
  <div className="sectionhead"><div><h2>CIR &amp; completion letter</h2><p className="hint">Assigned Realtor: {agentName||'Agent profile name unavailable'}</p></div></div>
  <div className="crm-form-grid"><label className="field">Receiving lawyer<select value={side} disabled={busy} onChange={e=>setSide(e.target.value as Side|'both')}><option value="seller">Seller’s lawyer</option><option value="buyer">Buyer’s lawyer</option><option value="both">Both lawyers — separate emails</option></select></label><label className="field">Additional completion instructions<textarea disabled={busy} maxLength={8000} value={instructions} onChange={e=>setInstructions(e.target.value)}/></label></div>
  {verificationError&&<p role="alert" className="notice">{verificationError}</p>}
  <div className={styles.selectorHead}><div><h3>Transaction documents</h3><p className="hint">{docs.length} uploaded or filed documents · choose separately for each lawyer</p></div><input aria-label="Search transaction documents" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search documents…"/></div>
  {chosen.map(recipient=><fieldset className={styles.files} key={recipient}><legend>{sideLabel(recipient)} <span className={styles.selectionCount}>{selectedIds(recipient).length} selected</span></legend>
   {checking?<p>Loading document status…</p>:!visible.length?<p className="hint">No matching documents.</p>:visible.map(d=><label className={styles.documentRow} key={d.id}><input type="checkbox" disabled={busy||!d.kind||d.generated||(!selections[recipient].includes(d.id)&&selectedIds(recipient).length>=20)} checked={selectedIds(recipient).includes(d.id)} onChange={e=>toggle(recipient,d.id,e.target.checked)}/><span className={styles.fileIcon}>{(d.kind||'file').toUpperCase()}</span><span className={styles.docName}>{d.name}<small>{d.generated?'Generated office record — not a supporting upload':!d.kind?'Convert to PDF to attach':d.privateRecord?'Confidential / check authority to share':d.approved?'Verified':'Uploaded · not verified'}</small></span></label>)}
   {needsConfirmation(recipient)&&<label className={styles.confirm}><input type="checkbox" checked={confirmations[recipient]} onChange={e=>setConfirmations(p=>({...p,[recipient]:e.target.checked}))}/>I reviewed the selected non-standard, unverified or confidential documents and authorize sharing them with this lawyer.</label>}
  </fieldset>)}
  <p className="hint">CIR, completion letter and an applicable Trust deposit receipt are added automatically. Nothing else is selected automatically. PDF, PNG, JPEG and short TXT files are supported; total email attachments must fit 10 MB including the generated files and logo.</p>
  {error&&!dialog.current?.open&&<p role="alert" className="notice">{error}</p>}
  <button ref={reviewButton} className="btn primary" type="button" disabled={busy||checking||!!verificationError||chosen.some(r=>needsConfirmation(r)&&!confirmations[r])} onClick={()=>void review()}>{busy?'Preparing…':side==='both'?'Review both lawyer emails':'Review email to lawyer'}</button>
  <dialog ref={dialog} className={styles.dialog} onCancel={e=>{e.preventDefault();if(!busy)void finish()}} aria-labelledby="rv-closing-review-title">
   <div className={styles.header}><div><h2 id="rv-closing-review-title">Review {packets.length===2?'both lawyer emails':'lawyer email'}</h2><p className="hint">Review the recipients, email body and attachments before sending.</p></div><button className="btn" type="button" disabled={busy} aria-label="Close review" onClick={()=>void finish()}>Close</button></div>
   <div className={styles.tabs}>{packets.map(p=><button type="button" className={'btn '+(p.side===active?'primary':'')} key={p.side} onClick={()=>{clearDocumentPreview();setActive(p.side)}}>{sideLabel(p.side)}{p.status==='accepted'?' ✓':p.status==='unconfirmed'?' — check history':''}</button>)}</div>
   {finished&&<div className={styles.outcomes} role="status"><strong>{packets.filter(p=>p.status==='accepted').length} of {packets.length} emails accepted</strong>{packets.map(p=><div key={p.side} className={p.status==='accepted'?styles.accepted:styles.failed}><b>{sideLabel(p.side)} — {p.status==='accepted'?'Accepted':'Not confirmed'}</b><span>{p.message}</span></div>)}</div>}
   {shown&&<div className={styles.body}>
    <dl className={styles.envelope}><dt>From</dt><dd>{shown.data.email_brand?.name} &lt;{shown.data.sender||'Not configured'}&gt;</dd><dt>Reply-to</dt><dd>{shown.data.reply_to||'Not configured'}</dd><dt>To</dt><dd>{shown.data.recipient.name} &lt;{shown.data.recipient.email}&gt;</dd><dt>Subject</dt><dd>{shown.data.subject||'CIR and completion instructions'}</dd></dl>
    {shown.data.sender?.startsWith('office-')&&<p className="hint">The shared mailbox still uses its original address. A short address or verified custom sender can be configured in Brokerage Mail.</p>}
    {!!shown.data.opposing_lawyer_missing?.length&&<p className="notice">Opposing lawyer contact details missing: {shown.data.opposing_lawyer_missing.join(', ')}. Missing fields are marked on the letter.</p>}
    <div className={styles.email}><header style={{borderBottomColor:shown.data.email_brand?.color||'#245343'}}>{shown.data.email_brand?.logo&&['image/png','image/jpeg'].includes(shown.data.email_brand.mime)&&<img src={'data:'+shown.data.email_brand.mime+';base64,'+shown.data.email_brand.logo} alt="Brokerage logo"/>}<strong>{shown.data.email_brand?.name}</strong>{shown.data.email_brand?.address.map((line,i)=><div key={i}>{line}</div>)}</header><div className={styles.message}>{shown.data.text}</div></div>
    <div className="sectionhead"><h3>Attachments ({shown.data.attachment_info?.length??shown.data.attachments.length})</h3>{shown.data.total_attachment_bytes!==undefined&&<span>{formatBytes(shown.data.total_attachment_bytes)} / {formatBytes(shown.data.attachment_limit_bytes||10485760)} including logo</span>}</div>
    {(shown.data.attachment_info||shown.data.attachments.map(f=>({filename:f.filename,bytes:Math.floor(f.content.length*3/4)}))).map((info,i)=><div className={styles.attachment} key={i}><div><strong>{info.filename}</strong><p className="hint">{formatBytes(info.bytes)}</p></div><button type="button" className="btn smallbtn" disabled={busy} onClick={()=>void openAttachment(info,shown)}>View file</button></div>)}
    {previewDoc&&<div className={styles.pdfPreview}><div className="sectionhead"><strong>{previewDoc.name}</strong><div className="actions"><a className="btn smallbtn" href={previewDoc.url} target="_blank" rel="noopener noreferrer">Open in new tab</a><button type="button" className="btn smallbtn" onClick={clearDocumentPreview}>Close file</button></div></div><iframe title={previewDoc.name} src={previewDoc.url} referrerPolicy="no-referrer"/></div>}
    {shown.message&&<div role="status" className="notice">{shown.message}</div>}
    {error&&<p role="alert" className="notice">{error}</p>}

   </div>}
   <div className={styles.footer}><button type="button" className="btn" disabled={busy} onClick={()=>void finish()}>{finished?'Done':'Cancel'}</button>{!finished&&<button type="button" className="btn primary" disabled={busy||packets.some(p=>p.status!=='ready')} onClick={()=>void send()}>{busy?'Sending…':packets.length===2?'Send both emails':'Send email'}</button>}</div>
  </dialog>
 </section>;
}
