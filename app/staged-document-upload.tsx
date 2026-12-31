'use client';
import {useCallback,useEffect,useMemo,useState,type ChangeEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import styles from './staged-document-upload.module.css';

type Phase='listing'|'offer'|'firm'|'completion';
type Deal={id:string;kind:string;representation?:string;rv_stage?:string|null;review_status:string;brokerage_id?:string|null;user_id:string};
type Document={id:string;name:string;path:string};
type Template={id:string;label:string;phase:Phase;required:boolean;sort_order:number;representation:string};
type Requirement={id:string;label:string;rv_phase:string;document_id:string|null;verified:boolean;rv_waived?:boolean;rv_required?:boolean;rv225_correction_requested?:boolean};
type UploadState={key:string;progress:boolean};
const maxBytes=20*1024*1024;
const allowedExtensions=/\.(pdf|png|jpg|jpeg|doc|docx|xls|xlsx|txt)$/i;
const phases:Phase[]=['listing','offer','firm','completion'];
const headings:Record<Phase,string>={listing:'New listing documents',offer:'Accepted offer documents',firm:'Subject removal & firm sale',completion:'Completion & closing documents'};
const friendlyNames:Record<string,string>={
 'Signed listing contract':'Multiple Listing Contract (signed)',
 'MLS listing sheet / listing details':'MLS Listing Sheet / Listing Details',
 'Disclosure (listing)':'Disclosure / Representation',
 'FINTRAC identity verification':'FINTRAC ID verification',
 'Listing addendum (if applicable)':'Listing addendum',
 'Signed purchase and sale contract':'Contract of Purchase and Sale (CPS)',
 'Commission disclosure':'Commission Disclosure',
 'Disclosure of services / representation':'Disclosure of Services / Representation',
 'FINTRAC identity verification — buyer(s)':'Buyer FINTRAC ID verification',
 'FINTRAC identity verification — seller(s)':'Seller FINTRAC ID verification',
 'Contract addendum (if applicable)':'Contract addendum',
 'Signed subject removal / unconditional contract':'Signed Subject Removal / Unconditional Contract',
 'Title search':'Title Search',
 'Property Disclosure Statement (PDS)':'Property Disclosure Statement (PDS)',
 'Receipt of funds':'Receipt of Funds',
 'Trade record sheet':'Trade Record Sheet',
 'Sale report form':'Sale Report Form',
 'Deposit cheque copy / deposit receipt':'Deposit Cheque Copy / Receipt',
 'Subject extension or other addendum (if applicable)':'Subject Extension / Additional Addendum',
 'Lawyer completion letter':'Lawyer Completion Confirmation','Brokerage completion confirmation (PDF)':'Brokerage Completion Confirmation PDF',
 'Commission Instruction Report — CIR (PDF)':'Commission Instruction Report (CIR)',
 'Internal commission payable statement (PDF)':'Internal Commission Payable PDF',
 'Closing addendum (if applicable)':'Closing Addendum / Additional Documents',
};
const isAddendum=(label:string)=>/addendum|extension/i.test(label);
const isIdentity=(label:string)=>/FINTRAC identity verification/i.test(label);

export default function StagedDocumentUpload({deal,docs,agentName,office,displayStatus,onSaved,onReadyChange,notify}:{
 deal:Deal;docs:Document[];agentName?:string;office:boolean;displayStatus?:string;onSaved:()=>Promise<void>;onReadyChange?:(ready:boolean)=>void;notify:(message:string)=>void;
}){
 const db=getSupabase()!;
 const [templates,setTemplates]=useState<Template[]>([]);
 const [requirements,setRequirements]=useState<Requirement[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [uploading,setUploading]=useState<UploadState|null>(null);
 const [refresh,setRefresh]=useState(0);
 // Do not show blank subject-removal/firm-sale requirements before the action is taken.
 // The signed documents are collected in Transaction Actions; the checklist is visible
 // afterwards for Back Office verification and the deal's audit record.
 const activePhases=useMemo<Phase[]>(()=>{
  if(deal.kind==='Listing')return ['listing'];
  if(['Sold','Completed','Archived'].includes(deal.rv_stage||''))return office?['offer','firm','completion']:['offer','firm'];
  return ['offer'];
 },[deal.kind,deal.rv_stage,office]);
 const load=useCallback(async()=>{
  setLoading(true);
  try{
   if(!deal.brokerage_id)throw new Error('This file must be linked to a brokerage before document checklists can load.');
   const [t,r]=await Promise.all([
    db.from('rv_compliance_templates').select('id,label,phase,required,sort_order,representation').eq('brokerage_id',deal.brokerage_id).eq('kind',deal.kind).eq('active',true).order('sort_order'),
    db.from('deal_requirements').select('id,label,rv_phase,document_id,verified,rv_waived,rv_required,rv225_correction_requested').eq('deal_id',deal.id)
   ]);
   if(t.error)throw new Error('Compliance templates unavailable. Install SQL 044 before Fix 046. '+t.error.message);
   if(r.error)throw new Error('Document checklist unavailable. '+r.error.message);
   setTemplates((t.data||[]).filter((v:Template)=>v.representation==='any'||v.representation===deal.representation));
   setRequirements(r.data||[]);setError('');
  }catch(e){setError((e as Error).message);setTemplates([]);setRequirements([])}
  finally{setLoading(false)}
 },[db,deal.brokerage_id,deal.id,deal.kind,deal.representation]);
 useEffect(()=>{void load()},[load,refresh,deal.rv_stage,deal.review_status]);
 const applicable=templates.filter(t=>activePhases.includes(t.phase));
 // Submission needs documents, not Back Office verification. Verification occurs only after submission.
 const initialPhase=deal.kind==='Listing'?'listing':'offer';
 const initialReq=templates.filter(t=>t.phase===initialPhase&&t.required);
 const correcting=!office&&deal.review_status==='Changes requested';
 const corrections=requirements.filter(r=>r.rv225_correction_requested);
 const ready=!loading&&!error&&(correcting?corrections.length===0:initialReq.length>0&&initialReq.every(t=>{
  const r=requirements.find(x=>x.label===t.label);
  return !!r&&(!!r.document_id||!!r.rv_waived);
 }));
 useEffect(()=>{onReadyChange?.(ready)},[ready,onReadyChange]);
 // Brokerage reviewers may inspect submitted agent documents but cannot upload or
 // replace them. The brokerage's own completion documents remain available later.
 const writable=(!office&&deal.review_status!=='Submitted')&&!['Archived','Collapsed'].includes(deal.rv_stage||'')&&!(deal.kind==='Listing'&&['Expired','Terminated','Sold'].includes(displayStatus||''));
 const officeMayUploadCompletion=office&&deal.rv_stage==='Completed'&&deal.review_status==='Approved';
 async function upload(event:ChangeEvent<HTMLInputElement>,t:Template){
  const files=Array.from(event.target.files||[]);event.target.value='';if(!files.length)return;
  if(!(writable||(officeMayUploadCompletion&&t.phase==='completion'))){notify('Only the Realtor may replace submitted documents. Back Office should request changes.');return}
  setUploading({key:t.id,progress:true});
  try{
   const auth=await db.auth.getUser();if(auth.error||!auth.data.user)throw new Error('Your sign-in session has expired.');
   let extra=!!requirements.find(x=>x.label===t.label&&x.document_id);
   let uploadedCount=0;
   for(const file of files){
    if(!allowedExtensions.test(file.name))throw new Error('Unsupported file type: '+file.name);
    if(file.size===0||file.size>maxBytes)throw new Error(file.name+': files must be between 1 byte and 20 MB.');
    const path=`${auth.data.user.id}/${deal.id}/${t.phase}/${crypto.randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g,'_')}`;
    const stored=await db.storage.from('transaction-files').upload(path,file,{upsert:false});
    if(stored.error)throw new Error('Storage upload failed: '+stored.error.message);
    const saved=await db.from('deal_documents').insert({deal_id:deal.id,path,name:file.name}).select('id').single();
    if(saved.error)throw new Error('Document uploaded but registration failed: '+saved.error.message);
    const linked=extra&&isIdentity(t.label)
     ?await db.rpc('rv055_link_extra_identity_doc',{p_deal:deal.id,p_document:saved.data.id,p_template_label:t.label})
     :await db.rpc('rv_link_uploaded_compliance_doc',{p_deal:deal.id,p_document:saved.data.id,p_template_label:t.label,p_additional:extra&&isAddendum(t.label)});
    if(linked.error)throw new Error('Document saved, but checklist linking failed: '+linked.error.message);
    uploadedCount++;
    extra=isAddendum(t.label)||isIdentity(t.label);
   }
   setRefresh(v=>v+1);await onSaved();notify(uploadedCount+' document'+(uploadedCount===1?'':'s')+' attached to '+(friendlyNames[t.label]||t.label));
  }catch(e){notify((e as Error).message);setRefresh(v=>v+1);await onSaved().catch(()=>{})}
  finally{setUploading(null)}
 }
 async function useSignedListing(t:Template,document:Document){
  if(office||!writable||deal.review_status!=='Draft'||t.label!=='Signed listing contract'||uploading||!docs.some(d=>d.id===document.id))return;
  if(!window.confirm('Use this completed SignVolt kit for the listing contract requirement? Confirm that it contains the signed listing contract. Back Office still reviews it.'))return;
  setUploading({key:t.id,progress:true});try{const linked=await db.rpc('rv_link_uploaded_compliance_doc',{p_deal:deal.id,p_document:document.id,p_template_label:t.label,p_additional:false});if(linked.error)throw new Error(linked.error.message);await load();await onSaved();notify('Signed listing contract attached for Back Office verification.');}catch(e){notify(e instanceof Error?e.message:'Could not attach signed listing contract.');}finally{setUploading(null)}
 }
 async function replaceCorrection(event:ChangeEvent<HTMLInputElement>,r:Requirement){
  const file=event.target.files?.[0];event.target.value='';if(!file||!correcting||!r.rv225_correction_requested||uploading)return;
  setUploading({key:r.id,progress:true});
  try{
   if(!allowedExtensions.test(file.name)||file.size<1||file.size>maxBytes)throw new Error('Choose a supported file up to 20 MB.');
   const auth=await db.auth.getUser();if(auth.error||!auth.data.user)throw new Error('Sign in again.');
   const path=`${auth.data.user.id}/${deal.id}/corrections/${crypto.randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g,'_')}`;
   const stored=await db.storage.from('transaction-files').upload(path,file,{upsert:false});if(stored.error)throw stored.error;
   const saved=await db.from('deal_documents').insert({deal_id:deal.id,path,name:file.name}).select('id').single();if(saved.error)throw saved.error;
   const linked=await db.rpc('rv225_replace_requested_doc',{p_deal:deal.id,p_requirement:r.id,p_document:saved.data.id});if(linked.error)throw linked.error;
   await load();await onSaved();notify('Replacement saved. Previously approved documents are unchanged.');
  }catch(e){notify((e as Error).message||'Unable to replace requested document');await load()}
  finally{setUploading(null)}
 }
 const phaseItems=(p:Phase)=>applicable.filter(t=>t.phase===p);
 const renderPhase=(phase:Phase)=>{
  const items=phaseItems(phase);if(items.length===0)return null;
  const complete=items.filter(t=>t.required&&requirements.find(r=>r.label===t.label)?.document_id).length;
  const required=items.filter(t=>t.required).length;
  const pending=phase==='firm'&&!['Sold','Completed','Archived'].includes(deal.rv_stage ?? '');
  const openNow=phase==='listing'||(phase==='offer'&&!['Sold','Completed','Archived'].includes(deal.rv_stage||''))||(phase==='firm'&&['Accepted offer','Sold'].includes(deal.rv_stage||''))||(phase==='completion'&&['Completed','Archived'].includes(deal.rv_stage||''));
  return <details key={phase} className={styles.phase} open={openNow?true:undefined} aria-label={headings[phase]}>
   <summary className={styles.phaseHeading}><strong>{headings[phase]}</strong><small>{required>0?`${complete}/${required} required uploaded`:'Optional supporting documents'}{pending?' · Next stage':''}</small></summary>
   {items.map(t=>{
    const r=requirements.find(x=>x.label===t.label);
    const f=r?.document_id?docs.find(d=>d.id===r.document_id):undefined;
    const added=requirements.filter(x=>x.label.startsWith(t.label+' — additional '));
    const verified=!!r?.verified, waived=!!r?.rv_waived;
    const busy=uploading!==null;
    const canUpload=office?officeMayUploadCompletion&&phase==='completion':writable;
    const disabled=busy||!canUpload||(!isAddendum(t.label)&&(verified||waived));
    return <div key={t.id} className={styles.item}>
     <div className={styles.itemLabel}><strong>{friendlyNames[t.label]||t.label}</strong><span className={t.required?styles.required:styles.optional}>{t.required?'Required':'Optional'}</span></div>
     <div className={styles.itemStatus}>{verified?'Verified by Back Office':waived?'Marked not applicable':f?`Uploaded: ${f.name} · Awaiting verification`:'Not uploaded'}{added.length>0?` · ${added.length} additional attachment(s)`:''}</div>
     <label className={`${styles.upload} ${disabled?styles.disabled:''}`}>
      {uploading?.key===t.id?'Uploading…':isAddendum(t.label)||isIdentity(t.label)?'＋ Add document(s)':f?'Replace uploaded file':'Choose file'}
      <input aria-label={'Upload '+(friendlyNames[t.label]||t.label)} type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.txt" multiple={isAddendum(t.label)||isIdentity(t.label)} disabled={disabled} onChange={e=>void upload(e,t)}/>
     </label>
     {!office&&deal.kind==='Listing'&&deal.review_status==='Draft'&&t.label==='Signed listing contract'&&!disabled&&!r?.document_id&&docs.filter(d=>d.name.startsWith('Signed listing document kit')&&d.path.startsWith(deal.user_id+'/'+deal.id+'/signvolt-')).map(d=><button type="button" className="btn smallbtn" key={d.id} onClick={()=>void useSignedListing(t,d)}>Use saved signed kit: {d.name}</button>)}
     {f&&!verified&&!waived&&<small className={styles.note}>A replacement keeps the earlier attachment in the audit history.</small>}
    </div>
   })}
  </details>
 }
 return <div className={styles.root}>
  <div className={styles.title}><h3>Upload by document type</h3><span>Realtor: {agentName||'Agent profile name unavailable'}</span><span>20 MB maximum per file</span></div>
  {office&&<p className={styles.helper}>Agent-stage documents are read-only in Back Office. Open and approve the submitted file, or request changes from the Realtor. Completion documents may be added by authorized Back Office staff after completion.</p>}
  {loading&&<p className={styles.helper}>Loading brokerage document requirements…</p>}
  {error&&<p role="alert" className={styles.error}>{error}</p>}
  {!loading&&!error&&applicable.length===0&&<p className={styles.helper}>No document templates are configured for this transaction. Ask Back Office to configure Compliance forms.</p>}
  {!loading&&!error&&correcting&&<section className={styles.phase}><h3 style={{margin:'12px 14px'}}>Documents requiring correction ({corrections.length})</h3><p className={styles.helper}>Only the requested files can be replaced. Previously approved documents remain approved and locked.</p>{corrections.length===0?<p className={styles.helper}>All requested replacements are saved. You can resubmit the transaction.</p>:corrections.map(r=><div className={styles.item} key={r.id}><div className={styles.itemLabel}><strong>{friendlyNames[r.label]||r.label}</strong><span className={styles.required}>Correction required</span></div><div className={styles.itemStatus}>{docs.find(d=>d.id===r.document_id)?.name||'Missing document'}</div><label className={`${styles.upload} ${uploading?styles.disabled:''}`}>{uploading?.key===r.id?'Uploading…':'Upload corrected document'}<input type="file" aria-label={'Replace '+r.label} accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.txt" disabled={!!uploading} onChange={e=>void replaceCorrection(e,r)}/></label></div>)}</section>}
  {!loading&&!error&&!correcting&&activePhases.map(renderPhase)}
  {!office&&!loading&&!error&&<p className={styles.helper}>{deal.kind==='Sale'&&!['Sold','Completed','Archived'].includes(deal.rv_stage||'')?`Accepted Offer: ${initialReq.filter(t=>requirements.some(r=>r.label===t.label&&!!r.document_id)).length}/${initialReq.length} required documents attached. Back Office can see these files as they are uploaded; no approval is needed yet. All offer and firm-sale documents will be reviewed together after subjects are removed or the sale becomes unconditional. Addenda are optional.`:'Required documents are submitted for Back Office review at the applicable stage. Uploading a file does not mean it has been approved.'} FINTRAC identity documents are private and must not be sent to conveyancing recipients.</p>}
 </div>;
}
