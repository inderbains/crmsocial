'use client';
import {useEffect,useRef,useState} from 'react';
import {getSupabase} from '../lib/supabase';
import styles from './ClosingReview.module.css';

type Side='buyer'|'seller';
type Doc={id:string;name:string;path:string};
type Attachment={filename:string;content:string};
type AttachmentInfo={filename:string;bytes:number;document_id?:string};
type Preview={email_brand?:{name:string;address:string[];color:string;logo:string;mime:string};subject?:string;sender?:string;reply_to?:string;text?:string;attachment_info?:AttachmentInfo[];total_attachment_bytes?:number;attachment_limit_bytes?:number;opposing_lawyer_missing?:string[];recipient:{name:string;email:string;side:Side};attachments:Attachment[];cir:string;letter:string;preview_hash:string;additional_files:number};
type Reviewed={side:Side;data:Preview;ids:string[];status:'ready'|'accepted'|'unconfirmed';message?:string};
const safeLabel=(label:string)=>/^(Signed purchase and sale contract|Commission disclosure|Disclosure of services \/ representation|Signed subject removal \/ unconditional contract|Title search|Property Disclosure Statement \(PDS\)|Contract addendum \(if applicable\)|Subject extension or other addendum \(if applicable\)|Closing addendum \(if applicable\))(?:$| — additional )/i.test(label);
const internalFile=/(?:commission[ _.-]*statement|commission[ _.-]*payable|internal|agent[ _.-]*(?:commission|payout|expense|gst)|office[ _.-]*fee|identity|fintrac|(?:^|[ _.-])(?:id|ids)(?:[ _.-]|$))/i;
const sideLabel=(s:Side)=>s==='buyer'?'Buyer’s lawyer':'Seller’s lawyer';
const formatBytes=(n:number)=>n>=1048576?(n/1048576).toFixed(2)+' MB':Math.max(1,Math.ceil(n/1024))+' KB';

export default function ClosingPanel({dealId,agentName,docs,notify,onSaved,onDeliveryAccepted,onDeliveryAttempted}:{dealId:string;agentName?:string;docs:Doc[];notify:(s:string)=>void;onSaved?:()=>Promise<void>;onDeliveryAccepted?:()=>void;onDeliveryAttempted?:()=>void}){
 const [side,setSide]=useState<Side|'both'>('seller'),[instructions,setInstructions]=useState(''),[selections,setSelections]=useState<Record<Side,string[]>>({buyer:[],seller:[]});
 const [packets,setPackets]=useState<Reviewed[]>([]),[active,setActive]=useState<Side>('seller'),[busy,setBusy]=useState(false),[verifiedIds,setVerifiedIds]=useState<string[]>([]),[verificationError,setVerificationError]=useState(''),[checking,setChecking]=useState(true),[error,setError]=useState('');
 const [previewDoc,setPreviewDoc]=useState<{name:string;url:string}|null>(null);
 const previewBlob=useRef<string|null>(null),previewSequence=useRef(0);
 function clearDocumentPreview(){previewSequence.current++;if(previewBlob.current){URL.revokeObjectURL(previewBlob.current);previewBlob.current=null}setPreviewDoc(null)}
 useEffect(()=>()=>{if(previewBlob.current)URL.revokeObjectURL(previewBlob.current)},[]);
 const dialog=useRef<HTMLDialogElement>(null),reviewButton=useRef<HTMLButtonElement>(null),inFlight=useRef(false);
 const db=getSupabase()!;
 const chosen:Side[]=side==='both'?['seller','buyer']:[side];
 useEffect(()=>{
  let live=true;setChecking(true);setVerifiedIds([]);setSelections({buyer:[],seller:[]});setVerificationError('');
  void db.from('deal_requirements').select('document_id,verified,label').eq('deal_id',dealId).not('document_id','is',null).then(({data,error})=>{
   if(!live)return;setChecking(false);
   if(error){setVerificationError('Unable to verify approved documents: '+error.message);return}
   const rows=data||[];setVerifiedIds([...new Set(rows.filter(r=>r.verified&&safeLabel(r.label)&&!rows.some(other=>other.document_id===r.document_id&&!safeLabel(other.label))).map(r=>String(r.document_id)))]);
  });return()=>{live=false};
 },[db,dealId]);
 const allowed=docs.filter(d=>verifiedIds.includes(d.id)&&!internalFile.test(d.name)&&/\.pdf$/i.test(d.name));
 async function invoke(action:'preview'|'send',recipient:Side,ids:string[],hash?:string){
  const {data,error}=await db.functions.invoke('closing-packet',{body:{action,deal_id:dealId,side:recipient,instructions,document_ids:ids,preview_hash:hash}});
  if(error){let message=error.message;try{const detail=await error.context?.json();if(detail?.error)message=detail.error}catch{}const status=(error.context as Response|undefined)?.status;
   if(status===404)message='Deploy the closing-packet Edge Function to this Supabase project.';
   throw new Error(message)}
  if(!data||data.error)throw new Error(data?.error||'No response from closing-packet');
  return data;
 }
 async function review(){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError('');
  try{
   const reviewed:Reviewed[]=[];
   for(const recipient of chosen){const ids=selections[recipient].filter(id=>allowed.some(d=>d.id===id));const data=await invoke('preview',recipient,ids) as Preview;reviewed.push({side:recipient,data,ids,status:'ready'})}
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
   notify(accepted===packets.length?'All reviewed emails accepted by provider.':accepted+' of '+packets.length+' emails accepted. Review the separate outcomes.');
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
  {chosen.map(recipient=><fieldset className={styles.files} key={recipient}><legend>{sideLabel(recipient)} — approved supporting PDFs</legend>
   {checking?<p>Checking document approvals…</p>:allowed.length===0?<p className="hint">No approved supporting PDFs available.</p>:allowed.map(d=><label key={d.id}><input type="checkbox" disabled={busy} checked={selections[recipient].includes(d.id)} onChange={e=>setSelections(previous=>({...previous,[recipient]:e.target.checked?[...previous[recipient],d.id]:previous[recipient].filter(id=>id!==d.id)}))}/>{d.name}</label>)}
  </fieldset>)}
  <p className="hint">CIR, completion letter and an applicable Trust deposit receipt are added automatically. Private identity and internal financial records are excluded. The reviewed file sizes must fit the mailbox’s 10 MB limit.</p>
  {error&&!dialog.current?.open&&<p role="alert" className="notice">{error}</p>}
  <button ref={reviewButton} className="btn primary" type="button" disabled={busy||checking||!!verificationError} onClick={()=>void review()}>{busy?'Preparing…':side==='both'?'Review both lawyer emails':'Review email to lawyer'}</button>
  <dialog ref={dialog} className={styles.dialog} onCancel={e=>{e.preventDefault();if(!busy)void finish()}} aria-labelledby="rv-closing-review-title">
   <div className={styles.header}><div><h2 id="rv-closing-review-title">Review {packets.length===2?'both lawyer emails':'lawyer email'}</h2><p className="hint">Review the recipients, email body and each PDF before sending.</p></div><button className="btn" type="button" disabled={busy} aria-label="Close review" onClick={()=>void finish()}>Close</button></div>
   <div className={styles.tabs}>{packets.map(p=><button type="button" className={'btn '+(p.side===active?'primary':'')} key={p.side} onClick={()=>{clearDocumentPreview();setActive(p.side)}}>{sideLabel(p.side)}{p.status==='accepted'?' ✓':p.status==='unconfirmed'?' — check history':''}</button>)}</div>
   {shown&&<div className={styles.body}>
    <dl className={styles.envelope}><dt>From</dt><dd>{shown.data.email_brand?.name} &lt;{shown.data.sender||'Not configured'}&gt;</dd><dt>Reply-to</dt><dd>{shown.data.reply_to||'Not configured'}</dd><dt>To</dt><dd>{shown.data.recipient.name} &lt;{shown.data.recipient.email}&gt;</dd><dt>Subject</dt><dd>{shown.data.subject||'CIR and completion instructions'}</dd></dl>
    {shown.data.sender?.startsWith('office-')&&<p className="hint">The shared mailbox still uses its original address. A short address or verified custom sender can be configured in Brokerage Mail.</p>}
    {!!shown.data.opposing_lawyer_missing?.length&&<p className="notice">Opposing lawyer contact details missing: {shown.data.opposing_lawyer_missing.join(', ')}. Missing fields are marked on the letter.</p>}
    <div className={styles.email}><header style={{borderBottomColor:shown.data.email_brand?.color||'#245343'}}>{shown.data.email_brand?.logo&&['image/png','image/jpeg'].includes(shown.data.email_brand.mime)&&<img src={'data:'+shown.data.email_brand.mime+';base64,'+shown.data.email_brand.logo} alt="Brokerage logo"/>}<strong>{shown.data.email_brand?.name}</strong>{shown.data.email_brand?.address.map((line,i)=><div key={i}>{line}</div>)}</header><div className={styles.message}>{shown.data.text}</div></div>
    <div className="sectionhead"><h3>Attachments ({shown.data.attachment_info?.length??shown.data.attachments.length})</h3>{shown.data.total_attachment_bytes!==undefined&&<span>{formatBytes(shown.data.total_attachment_bytes)} / {formatBytes(shown.data.attachment_limit_bytes||10485760)} including logo</span>}</div>
    {(shown.data.attachment_info||shown.data.attachments.map(f=>({filename:f.filename,bytes:Math.floor(f.content.length*3/4)}))).map((info,i)=><div className={styles.attachment} key={i}><div><strong>{info.filename}</strong><p className="hint">{formatBytes(info.bytes)}</p></div><button type="button" className="btn smallbtn" disabled={busy} onClick={()=>void openAttachment(info,shown)}>View PDF</button></div>)}
    {previewDoc&&<div className={styles.pdfPreview}><div className="sectionhead"><strong>{previewDoc.name}</strong><div className="actions"><a className="btn smallbtn" href={previewDoc.url} target="_blank" rel="noopener noreferrer">Open in new tab</a><button type="button" className="btn smallbtn" onClick={clearDocumentPreview}>Close PDF</button></div></div><iframe title={previewDoc.name} src={previewDoc.url} referrerPolicy="no-referrer"/></div>}
    {shown.message&&<div role="status" className="notice">{shown.message}</div>}
    {error&&<p role="alert" className="notice">{error}</p>}
    {finished&&<div className="notice" role="status">{packets.map(p=><p key={p.side}>{sideLabel(p.side)}: {p.status==='accepted'?'Accepted by provider':'Not confirmed — check history'}</p>)}</div>}
   </div>}
   <div className={styles.footer}><button type="button" className="btn" disabled={busy} onClick={()=>void finish()}>{finished?'Done':'Cancel'}</button>{!finished&&<button type="button" className="btn primary" disabled={busy||packets.some(p=>p.status!=='ready')} onClick={()=>void send()}>{busy?'Sending…':packets.length===2?'Send both emails':'Send email'}</button>}</div>
  </dialog>
 </section>;
}
