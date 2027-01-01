'use client';
import SmartForms from './smart-forms-116';
import ListingForm from './listing-form-277';
import {emptyListingFormDetails,listingDetailsForDeal,cleanListingFormDetails,listingPropertyAddress,listingSellerNames} from '../lib/rv271-smart-form-prefill';
import ListingSigningPanel from './listing-signing-271';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import type {SupabaseClient} from '@supabase/supabase-js';
import ManualContactInput from './manual-contact-input';
import {currentTransactionIndex} from '../lib/current-transaction.mjs';
import AgentReports from './agent-reports';
import TransactionActions, {firmDocumentFields, type FirmKey} from './transaction-actions';
import StagedDocumentUpload from './staged-document-upload';
import PostFirmDetails from './post-firm-details';
import {listingStatus,type ListingTerms} from '../lib/listing-status';
import DealAdmin from './deal-admin';
import DirectFileReview from './direct-file-review';
import {transactionLabel} from '../lib/agent-reports';
import {matchesTransactionReference,transactionSide} from '../lib/transaction-sides.mjs';
import type {Lawyer} from '../lib/lawyers';
import AutomaticCommissionStatement from './automatic-commission-statement';
import ClosingPanel from './closing-panel';
import LawyerEmailHistory from './lawyer-email-history';
import TransactionCommissionPayout from './transaction-commission-payout';
import TransactionTrustReceipt from './transaction-trust-receipt';
import TransactionDepositSummary from './transaction-deposit-summary';
import {calculateClosing,money} from '../supabase/functions/_shared/calculations.mjs';
import {downloadName,makeClosedFileZip,saveLocalBlob,type ArchiveZipFile} from './closed-file-download';
type Deal={rv277_listing_details?:unknown;rv215_direct_entry?:boolean;pid:string;legal_description:string;contract_date:string|null;possession_date:string|null;adjustment_date:string|null;deposit_due_date:string|null;cooperating_brokerage:string;cooperating_agent:string;cooperating_email:string;parent_listing_id:string|null;rv_stage:string|null;rv_firm_date:string|null;rv_completed_date:string|null;rv_completion_letter:string|null;rv_funds_verified:boolean;rv_post_firm_details_confirmed?:boolean;rv105_received_on?:string|null;rv105_receipt_status?:string|null;rv105_receipt_ledger_id?:string|null;rv108_lawyer_release_id?:string|null;rv108_commission_receipt_id?:string|null;rv108_general_credit_id?:string|null;rv106_trust_transfer_id?:string|null;rv106_general_transfer_id?:string|null;rv_deleted_at?:string|null;updated_at:string;id:string;user_id:string;kind:string;address:string;client_name:string;mls_number:string;price:number|null;sale_price:number|null;listing_date:string|null;subject_date:string|null;completion_date:string|null;notes:string;review_status:string;review_notes:string;transaction_number:number|null;brokerage_id:string|null;buyer_name:string;seller_name:string;buyer_lawyer_id:string|null;seller_lawyer_id:string|null;buyer_lawyer:Lawyer|null;seller_lawyer:Lawyer|null;representation:'listing'|'selling';listing_commission:number;selling_commission:number;deposit_amount:number;deposit_holder:'our_brokerage'|'other_brokerage';deposit_brokerage:string;gst_rate:number};
type Doc={id:string;name:string;path:string;deal_id:string};
type RelatedFileGroup={id:string;kind:string;rv_stage:string|null;review_status:string;transaction_number:number|null;documents:Doc[]};
function submittedDocumentStage(doc:Doc){
 const parts=doc.path.split('/');
 const phase=parts.length>=4?parts[2]:'';
 return ({listing:'Listing',offer:'Accepted Offer',firm:'Firm Sale',completion:'Completion',action:'Transaction action'} as Record<string,string>)[phase]||'';
}
type DealInput=Omit<Deal,'rv215_direct_entry'|'id'|'user_id'|'review_status'|'review_notes'|'brokerage_id'|'transaction_number'|'buyer_lawyer'|'seller_lawyer'|'rv_stage'|'rv_firm_date'|'rv_completed_date'|'rv_completion_letter'|'rv_funds_verified'|'updated_at'>;
const fresh=(kind:string):DealInput=>({pid:'',legal_description:'',contract_date:null,possession_date:null,adjustment_date:null,deposit_due_date:null,cooperating_brokerage:'',cooperating_agent:'',cooperating_email:'',parent_listing_id:null,kind,address:'',client_name:'',mls_number:'',price:null,sale_price:null,listing_date:null,subject_date:null,completion_date:null,notes:'',buyer_name:'',seller_name:'',buyer_lawyer_id:null,seller_lawyer_id:null,representation:'selling',listing_commission:0,selling_commission:0,deposit_amount:0,deposit_holder:'our_brokerage',deposit_brokerage:'',gst_rate:5});

type OfferAttachment = { label:string; title:string; multiple?:boolean; required:boolean; phase?:'offer'|'firm'; pdfOnly?:boolean };
const requiredOfferAttachments=(side:'listing'|'selling'):OfferAttachment[]=>[
 {label:'Signed purchase and sale contract',title:'Accepted Offer / Contract of Purchase and Sale (CPS)',required:true},
 {label:'Commission disclosure',title:'Commission Disclosure',required:true},
 {label:'Disclosure of services / representation',title:'Disclosure of Services / Representation',required:true},
 {label:side==='listing'?'FINTRAC identity verification — seller(s)':'FINTRAC identity verification — buyer(s)',title:side==='listing'?'Seller ID(s)':'Buyer ID(s)',multiple:true,required:true},
 {label:'Contract addendum (if applicable)',title:'Additional addendum(s), if any',multiple:true,required:false}
];
// Direct Sold uses one signed unconditional CPS for both compliance requirements.
const directSaleAttachments=(side:'listing'|'selling'):OfferAttachment[]=>[
 ...requiredOfferAttachments(side).filter(f=>f.required).map(f=>f.label==='Signed purchase and sale contract'?{...f,title:'Signed unconditional Contract of Purchase and Sale (PDF)',pdfOnly:true}:f),
 ...firmDocumentFields.filter(f=>f.key!=='signed'&&(!f.representation||f.representation===side)).map(f=>({label:f.template,title:f.label,required:true,phase:'firm' as const})),
 ...requiredOfferAttachments(side).filter(f=>!f.required)
];
const acceptedOfferAllowed=/\.(pdf|png|jpe?g|docx?|xlsx?|txt)$/i;
export default function Transactions({userId,backOffice,view,notify,initialDealId,initialFocus,database}:{database?:SupabaseClient;userId:string;backOffice:boolean;view:string;initialDealId?:string;initialFocus?:string;notify:(s:string)=>void}){
 const [listingDetails,setListingDetails]=useState(emptyListingFormDetails);
 const [expiry,setExpiry]=useState(''); const [summaries,setSummaries]=useState<{id:string;display_status:string;parent_listing_id:string|null}[]>([]);
 const [agentFilter,setAgentFilter]=useState('');
 const [officeAgents,setOfficeAgents]=useState<{user_id:string;full_name:string}[]>([]);
 const [fileOwnerName,setFileOwnerName]=useState('');
 useEffect(()=>{if(!backOffice)return;void(async()=>{const m=await (database??getSupabase()!).from('brokerage_members').select('brokerage_id,role').eq('user_id',userId).maybeSingle();if(m.data?.role!=='admin')return;const r=await (database??getSupabase()!).from('office_agents').select('user_id,full_name').eq('brokerage_id',m.data.brokerage_id);if(r.data)setOfficeAgents(r.data.filter(a=>a.user_id))})();},[backOffice,userId]);
 function agentLink(owner:string){const p=officeAgents.find(a=>a.user_id===owner);return backOffice&&p?<button className="text-link no-print" onClick={()=>window.dispatchEvent(new CustomEvent('realvolt:agent-profile',{detail:owner}))}>{p.full_name}</button>:null}
 const [documentRevision,setDocumentRevision]=useState(0);
 const [emailHistoryRevision,setEmailHistoryRevision]=useState(0);
 const [linkedListingDocs,setLinkedListingDocs]=useState<Doc[]>([]);
 const [relatedHistory,setRelatedHistory]=useState<{key:string;groups:RelatedFileGroup[];error:string;loading:boolean}>({key:'',groups:[],error:'',loading:false});
 const [archiveManifest,setArchiveManifest]=useState<Array<{id:string;name:string;path:string;phase:string}>>([]);
 const [exportBusy,setExportBusy]=useState(false);
 const [exportStatus,setExportStatus]=useState('');
 const [requiredReady,setRequiredReady]=useState(false);
 const [extraDocName,setExtraDocName]=useState('');
  const [saleSaveError,setSaleSaveError]=useState('');
  const [offerSavingDraft,setOfferSavingDraft]=useState(false);
  const [offerOutcome,setOfferOutcome]=useState<'conditional'|'direct_sold'>('conditional');
  const [pendingDirectSold,setPendingDirectSold]=useState<{id:string;documents:Partial<Record<FirmKey,string>>}|null>(null);
  const [offerAttachments,setOfferAttachments]=useState<Record<string,File[]>>({});
  const [savedOfferAttachmentIds,setSavedOfferAttachmentIds]=useState<Record<string,string>>({});
 const [rows,setRows]=useState<Deal[]>([]),[loadedDocs,setDocs]=useState<Doc[]>([]),[selected,setSelected]=useState<string|null>(null),[editing,setEditing]=useState<(ReturnType<typeof fresh>&{id?:string})|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(true),[query,setQuery]=useState(''),[review,setReview]=useState('');
 const [listingTerms,setListingTerms]=useState<ListingTerms[]>([]),[listingFilter,setListingFilter]=useState('All statuses'),[,setTodayTick]=useState(0),[statusError,setStatusError]=useState('');
 function beginEdit(d:DealInput&{id?:string;buyer_lawyer?:Lawyer|null;seller_lawyer?:Lawyer|null;rv215_direct_entry?:boolean}){setSaleSaveError('');setOfferSavingDraft(false);setOfferOutcome(d.rv215_direct_entry?'direct_sold':'conditional');setOfferAttachments({});setSavedOfferAttachmentIds({});setListingDetails(listingDetailsForDeal(d));setEditing(d);setExpiry(listingTerms.find(t=>t.id===d.id)?.expiry_date||'')}
 const db=(database??getSupabase()!);
 const loadStatuses=useCallback(async()=>{const all:ListingTerms[]=[];for(let i=0;;i+=1000){const base=db.from('deal_listing_status').select('*');const r=await (database?base.eq('user_id',userId):base).order('id').range(i,i+999);if(r.error){setStatusError('Install supabase/007_listing_status.sql to enable listing expiry and termination.');return}all.push(...r.data);if(r.data.length<1000)break}setListingTerms(all);const summary=db.from('rv_tx_summary').select('id,display_status,parent_listing_id');const sr=await (database?summary.eq('user_id',userId):summary);if(sr.error){setStatusError(sr.error.message);return}setSummaries(sr.data||[]);setStatusError('')},[db,database,userId]);
 useEffect(()=>{void loadStatuses();const tick=()=>{setTodayTick(n=>n+1);void loadStatuses()};const timer=setInterval(tick,60000);window.addEventListener('focus',tick);return()=>{clearInterval(timer);window.removeEventListener('focus',tick)}},[loadStatuses]);
 function statusFor(d:Deal){if(d.rv215_direct_entry&&d.rv_stage==='Accepted offer'&&d.review_status==='Draft')return 'Direct Sold draft';const t=listingTerms.find(t=>t.id===d.id);return summaries.find(s=>s.id===d.id)?.display_status||(d.kind==='Sale'?(d.rv_stage||'Needs confirmation'):listingStatus(d.kind,t?.expiry_date||null,t?.termination_date||null))}
 function stageColor(d:Deal){const status=statusFor(d);if(d.kind==='Sale'&&['Sold','Completed','Archived'].includes(d.rv_stage||'')||status==='Sold')return '#c93333';if(status==='Accepted offer'||d.rv_stage==='Accepted offer')return '#d47c1f';if(status==='Active')return '#2d7a52';return null;}
 function visibleStage(d:Deal){if(d.kind==='Sale'&&d.rv_stage==='Archived')return 'Completed · Archived';if(d.kind==='Sale'&&d.rv_stage==='Completed')return 'Completed';return statusFor(d);}
 const stageBorder=(d:Deal)=>{const color=stageColor(d);return color?{border:'2px solid '+color,borderRadius:11}:undefined};
 const stageBadge=(d:Deal)=>{const color=stageColor(d);return color?{border:'1px solid '+color,color,background:'transparent'}:undefined};
 const reload=useCallback(async(quiet=false)=>{if(!quiet)setLoading(true);try{let q=db.from('deal_files').select('*').is('rv_deleted_at',null).order('created_at',{ascending:false});q=initialDealId?q.eq('id',initialDealId):backOffice?q.or('review_status.neq.Draft,and(kind.eq.Sale,rv_stage.eq."Accepted offer")'):q.eq('user_id',userId);const r=await q;if(r.error)throw r.error;const records:Deal[]=r.data||[];
 if(backOffice&&initialDealId&&records[0]?.kind==='Listing'&&records[0].brokerage_id){const parent=records[0];const children=await db.from('deal_files').select('*').eq('parent_listing_id',parent.id).eq('brokerage_id',parent.brokerage_id).eq('user_id',parent.user_id).eq('kind','Sale').is('rv_deleted_at',null).or('review_status.neq.Draft,and(kind.eq.Sale,rv_stage.eq."Accepted offer")');if(children.error)throw children.error;records.push(...(children.data||[]));}setRows(records);setError('')}catch(e){setError((e as Error).message+' — Check that supabase/004_transactions.sql has been installed.')}finally{if(!quiet)setLoading(false)}},[db,userId,backOffice,initialDealId]);
 useEffect(()=>{void reload()},[reload,view]);
  // Keep Back Office's Submitted queue in sync after an agent resubmits corrections.
  useEffect(()=>{if(!backOffice)return;const refresh=()=>{void reload(true);void loadStatuses()};const timer=setInterval(refresh,15000);window.addEventListener('focus',refresh);return()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}},[backOffice,reload,loadStatuses]);
 const currentIndex=currentTransactionIndex(rows);
 const currentSelected=selected&&backOffice?currentIndex.currentId(selected):selected;
 const active=rows.find(d=>d.id===currentSelected),locked=!!active&&!['Draft','Changes requested'].includes(active.review_status);
 // Never render documents left in state from the previously opened file.
 const docs=loadedDocs.filter(doc=>doc.deal_id===currentSelected);
 const historyKey=active?`${userId}:${active.id}:${active.brokerage_id||''}`:'';
 const history=relatedHistory.key===historyKey?relatedHistory:{key:historyKey,groups:[],error:'',loading:true};
 // Resolve the file owner from the brokerage's central agent profile, not the client or cooperating agent.
 // The current agent can also use their personal workspace profile as a fallback.
 useEffect(()=>{
  let live=true;
  if(!active?.user_id){setFileOwnerName('');return ()=>{live=false};}
  const owner=active.user_id;
  const ownerBrokerageId=active.brokerage_id;
  const listed=officeAgents.find(a=>a.user_id===owner&&a.full_name?.trim());
  if(listed){setFileOwnerName(listed.full_name.trim());return ()=>{live=false};}
  setFileOwnerName('');
  void (async()=>{
   let profileQuery=db.from('office_agents').select('full_name').eq('user_id',owner);
   if(ownerBrokerageId)profileQuery=profileQuery.eq('brokerage_id',ownerBrokerageId);
   const profile=await profileQuery.maybeSingle();
   if(!live)return;
   if(profile.data?.full_name?.trim()){setFileOwnerName(profile.data.full_name.trim());return;}
   if(owner===userId){
    const personal=await db.from('agent_workspace_profiles').select('full_name').eq('user_id',owner).maybeSingle();
    if(!live)return;
    if(personal.data?.full_name?.trim()){setFileOwnerName(personal.data.full_name.trim());return;}
    if(database)return;
    const auth=await db.auth.getUser();
    if(live)setFileOwnerName(String(auth.data.user?.user_metadata?.full_name||'').trim());
   }
  })();
  return()=>{live=false};
 },[active?.user_id,active?.brokerage_id,officeAgents,userId,db]);
 useEffect(()=>{setSelected(initialDealId||null);setEditing(null)},[view,initialDealId]);
 useEffect(()=>{
  if(!active?.id)return;
  const target=initialFocus==='compliance'&&backOffice&&active.review_status==='Submitted'?'rv-direct-file-review':initialFocus==='corrections'&&!backOffice&&active.review_status==='Changes requested'?'rv-agent-resubmit-corrections':null;
  if(!target)return;
  const frame=requestAnimationFrame(()=>document.getElementById(target)?.scrollIntoView({behavior:'smooth',block:'start'}));
  return()=>cancelAnimationFrame(frame);
 },[initialFocus,active?.id,active?.review_status,backOffice]);
 useEffect(()=>{setRequiredReady(false)},[selected]);
 // Preserve original listing attachments throughout the linked sale, not just after archive.
 // Database and storage row-level policies still decide which attachments the viewer can access.
 useEffect(()=>{
  setLinkedListingDocs([]);
  if(active?.kind!=='Sale'||!active.parent_listing_id||backOffice&&active.rv_stage!=='Archived')return;
  let live=true;
  void db.from('deal_documents').select('id,name,path,deal_id').eq('deal_id',active.parent_listing_id).order('created_at').then(result=>{
   if(live&&!result.error)setLinkedListingDocs(result.data||[]);
  });
  return()=>{live=false};
 },[db,backOffice,active?.id,active?.kind,active?.rv_stage,active?.parent_listing_id,documentRevision]);
 useEffect(()=>{
  setArchiveManifest([]);setExportStatus('');
  if(active?.kind!=='Sale'||active.rv_stage!=='Archived'||!backOffice)return;
  let live=true;
  void (async()=>{
   const r=await db.from('rv_closed_file_folders').select('document_manifest').eq('deal_id',active.id).maybeSingle();
   if(!live)return;
   if(r.error){setExportStatus('Archive manifest unavailable: '+r.error.message);return;}
   const raw=r.data?.document_manifest;
   if(Array.isArray(raw))setArchiveManifest(raw.filter((x):x is {id:string;name:string;path:string;phase:string}=>x&&typeof x.path==='string'&&typeof x.name==='string'&&typeof x.phase==='string'));
  })();
  return()=>{live=false};
 },[db,active?.id,active?.rv_stage,active?.kind,backOffice]);
 useEffect(()=>{setReview('');setDocs([])},[currentSelected,userId]);
 useEffect(()=>{
  if(!currentSelected)return;
  let live=true,inFlight=false;
  const refresh=async()=>{
   if(!live||inFlight)return;inFlight=true;
   try{
    const result:Doc[]=[];
    for(let start=0;live;start+=500){
     const r=await db.from('deal_documents').select('*').eq('deal_id',currentSelected).order('created_at').order('id').range(start,start+499);
     if(r.error)throw r.error;result.push(...(r.data||[]));if((r.data||[]).length<500)break;
    }
    if(live)setDocs(result);
   }catch(e){if(live){setDocs([]);notify((e as Error).message)}}finally{inFlight=false}
  };
  void refresh();
  const onFocus=()=>void refresh();
  const timer=backOffice?window.setInterval(onFocus,15000):undefined;
  if(backOffice)window.addEventListener('focus',onFocus);
  return()=>{live=false;if(timer!==undefined)window.clearInterval(timer);window.removeEventListener('focus',onFocus)};
 },[currentSelected,db,notify,backOffice,userId,documentRevision]);
 // Read only the actual parent/child relationship, never match on address or client name.
 // Use the normal authenticated client: existing RLS and Storage rules remain authoritative.
 useEffect(()=>{
  if(!backOffice||!active?.id||!active.brokerage_id||active.rv_stage==='Archived')return;
  const id=active.id,brokerage=active.brokerage_id,owner=active.user_id,kind=active.kind,parent=active.parent_listing_id;
  if(kind!=='Listing'&&(kind!=='Sale'||!parent)){
   setRelatedHistory({key:historyKey,groups:[],error:'',loading:false});return;
  }
  let live=true,inFlight=false;
  setRelatedHistory({key:historyKey,groups:[],error:'',loading:true});
  const refresh=async()=>{
   if(!live||inFlight)return;inFlight=true;
   try{
    const related:Omit<RelatedFileGroup,'documents'>[]=[];
    for(let start=0;live;start+=500){
     let q=db.from('deal_files').select('id,kind,rv_stage,review_status,transaction_number').eq('brokerage_id',brokerage).eq('user_id',owner).is('rv_deleted_at',null);
     q=kind==='Listing'?q.eq('kind','Sale').eq('parent_listing_id',id):q.eq('kind','Listing').eq('id',parent!);
     const r=await q.order('id').range(start,start+499);
     if(r.error)throw r.error;related.push(...(r.data||[]));if((r.data||[]).length<500)break;
    }
    const groups:RelatedFileGroup[]=[];
    for(const file of related){
     if(!live)return;
     const documents:Doc[]=[];
     for(let start=0;live;start+=500){
      const r=await db.from('deal_documents').select('id,name,path,deal_id').eq('deal_id',file.id).order('created_at').order('id').range(start,start+499);
      if(r.error)throw r.error;documents.push(...(r.data||[]));if((r.data||[]).length<500)break;
     }
     groups.push({...file,documents:Array.from(new Map(documents.map(d=>[d.id,d])).values())});
    }
    if(live)setRelatedHistory({key:historyKey,groups,error:'',loading:false});
   }catch(e){if(live)setRelatedHistory({key:historyKey,groups:[],error:'Could not load related documents: '+(e as Error).message,loading:false})}finally{inFlight=false}
  };
  void refresh();const onFocus=()=>void refresh();const timer=window.setInterval(onFocus,15000);window.addEventListener('focus',onFocus);
  return()=>{live=false;window.clearInterval(timer);window.removeEventListener('focus',onFocus)};
 },[db,backOffice,historyKey,active?.id,active?.brokerage_id,active?.user_id,active?.kind,active?.parent_listing_id,active?.rv_stage,documentRevision]);
 async function run(fn:()=>Promise<void>){setBusy(true);try{await fn()}catch(e){notify((e as Error).message)}finally{setBusy(false)}}
  async function save(e:FormEvent){
   e.preventDefault();if(!editing)return;
   setSaleSaveError('');
   await run(async()=>{try{
    const {id}=editing;
    const creatingAcceptedOffer=editing.kind==='Sale'&&!id;
    const usingOfferUpload=creatingAcceptedOffer||offerSavingDraft;
    const directEntry=editing.kind==='Sale'&&offerOutcome==='direct_sold'&&(!id||Object.keys(offerAttachments).length>0||Object.keys(savedOfferAttachmentIds).length>0);
    const offerFields=editing.kind==='Sale'?(directEntry?directSaleAttachments(editing.representation):requiredOfferAttachments(editing.representation)):[];
    // The agent must select the required documents on THIS screen when making an Accepted Offer.
    // A partially saved sale can be retried with the same file and the selected browser files.
    if(usingOfferUpload||directEntry){
     const missing=offerFields.filter(f=>f.required&&!offerAttachments[f.label]?.length&&!savedOfferAttachmentIds[f.label+'|0']);
     if(missing.length)throw new Error('Select all required documents: '+missing.map(f=>f.title).join(', '));
    }
    for(const field of offerFields)for(const file of offerAttachments[field.label]||[]){
     if(field.pdfOnly&&(!/\.pdf$/i.test(file.name)||(file.type&&file.type!=='application/pdf')))throw new Error('The signed unconditional CPS must be a PDF.');
     if(!acceptedOfferAllowed.test(file.name)||file.size<1||file.size>20*1024*1024)
      throw new Error(file.name+': use PDF, image, Word, Excel or TXT (maximum 20 MB).');
    }
    // Preflight mandatory template definitions BEFORE inserting a sale, so an unconfigured
    // brokerage doesn't accumulate new Accepted Offer drafts from failed submissions.
    if(usingOfferUpload||directEntry){
     const member=await db.from('brokerage_members').select('brokerage_id').eq('user_id',userId).maybeSingle();if(member.error||!member.data?.brokerage_id)throw Error('An active brokerage membership is needed before saving a sale.');
     const templateCheck=await db.from('rv_compliance_templates').select('label,required,representation,phase').eq('brokerage_id',member.data.brokerage_id).eq('kind','Sale').in('phase',directEntry?['offer','firm']:['offer']).eq('active',true);
     if(templateCheck.error)throw new Error('Cannot read Accepted Offer document requirements: '+templateCheck.error.message);
     const missingTemplates=offerFields.filter(f=>f.required&&!templateCheck.data?.some(t=>t.label===f.label&&t.phase===(f.phase||'offer')&&t.required&&(t.representation==='any'||t.representation===editing.representation)));
     if(missingTemplates.length)throw new Error('Required document categories missing: '+missingTemplates.map(f=>f.title).join(', '));
     if(directEntry&&!templateCheck.data?.some(t=>t.label==='Signed subject removal / unconditional contract'&&t.phase==='firm'&&t.required&&(t.representation==='any'||t.representation===editing.representation)))throw new Error('Missing firm-sale signed contract category. Ask Back Office to install the transaction templates.');
    }
    const values=Object.fromEntries(Object.keys(fresh(editing.kind)).map(k=>[k,editing[k as keyof DealInput]]));
    values.address=editing.address.trim();
    values.client_name=editing.kind==='Sale'?(editing.representation==='selling'?editing.buyer_name:editing.seller_name):editing.client_name;
    if(editing.kind==='Listing'){
     const details=cleanListingFormDetails(listingDetails);
     const names=listingSellerNames(details),address=listingPropertyAddress(details);
     if(!details.seller1||!names||!address||details.addressMode==='structured'&&(!details.propertyStreet||!details.propertyCity))throw new Error('Enter at least one seller, a property street name and municipality, or retain the previously saved full address.');
     if(!expiry||!editing.listing_date||expiry<editing.listing_date)throw new Error('Enter an expiry date on or after the listing effective date.');
     values.address=address;values.client_name=names;values.seller_name=names;values.rv277_listing_details=details;
    }
    const r=id?await db.from('deal_files').update(values).eq('id',id).select().single():await db.from('deal_files').insert({...values,user_id:userId,rv215_direct_entry:directEntry}).select().single();
    if(r.error)throw r.error;
    if(editing.kind==='Listing'){
     const t=await db.from('listing_terms').upsert({deal_id:r.data.id,expiry_date:expiry});
     if(t.error){setEditing({...editing,id:r.data.id});throw t.error}
    }
    let directDocuments:Partial<Record<FirmKey,string>>={};
    if(editing.kind==='Sale'&&(usingOfferUpload||directEntry||Object.keys(offerAttachments).length>0)){
     // Persist the ID immediately so a failed upload retries the same sale instead of creating a duplicate.
     setEditing({...editing,id:r.data.id});setOfferSavingDraft(true);
     const required=offerFields.filter(f=>f.required);
     const templates=await db.from('rv_compliance_templates').select('label,required,representation,active,phase')
       .eq('brokerage_id',r.data.brokerage_id).eq('kind','Sale').in('phase',directEntry?['offer','firm']:['offer']).eq('active',true);
     if(templates.error)throw new Error('Could not load Accepted Offer requirements: '+templates.error.message);
     const missingTemplates=required.filter(f=>!templates.data?.some(t=>t.label===f.label&&t.phase===(f.phase||'offer')&&(t.representation==='any'||t.representation===editing.representation)&&t.required));
     if(missingTemplates.length)throw new Error('Accepted Offer requirements are missing in Supabase. Install Fix 063 SQL, then retry the same sale: '+missingTemplates.map(f=>f.title).join(', '));
     const uploaded={...savedOfferAttachmentIds};
     for(const field of offerFields){
      const files=offerAttachments[field.label]||[];
      for(let i=0;i<files.length;i++){
       const key=field.label+'|'+i;
       if(uploaded[key])continue;
       const file=files[i];
       const path=`${userId}/${r.data.id}/${field.phase||'offer'}/${crypto.randomUUID()}-${file.name.replace(/[^A-Za-z0-9._-]/g,'_')}`;
       const stored=await db.storage.from('transaction-files').upload(path,file,{upsert:false});
       if(stored.error)throw new Error('Could not upload '+field.title+': '+stored.error.message);
       const registered=await db.from('deal_documents').insert({deal_id:r.data.id,name:file.name,path}).select('id').single();
       if(registered.error)throw new Error('Saved '+file.name+' but could not register it: '+registered.error.message);
       const linked=await db.rpc('rv_link_uploaded_compliance_doc',{
        p_deal:r.data.id,p_document:registered.data.id,p_template_label:field.label,
        p_additional:i>0
       });
       if(linked.error)throw new Error('Uploaded '+file.name+' but could not link '+field.title+': '+linked.error.message);
       uploaded[key]=registered.data.id;setSavedOfferAttachmentIds({...uploaded});
      }
     }
     // Verify that required documents have actually been linked, not just selected in the browser.
     const check=await db.from('deal_requirements').select('label,document_id,rv_phase').eq('deal_id',r.data.id).in('rv_phase',directEntry?['offer','firm']:['offer']).eq('rv_required',true);
     if(check.error)throw check.error;
     const missing=required.filter(f=>!check.data?.some(x=>x.label===f.label&&x.rv_phase===(f.phase||'offer')&&x.document_id));
     if(missing.length)throw new Error('Transaction is not document-complete: '+missing.map(f=>f.title).join(', '));
     if(directEntry){
      const cps=check.data?.find(x=>x.label==='Signed purchase and sale contract'&&x.rv_phase==='offer')?.document_id;
      if(!cps)throw new Error('Signed unconditional CPS is missing.');
      const signed=check.data?.find(x=>x.label==='Signed subject removal / unconditional contract'&&x.rv_phase==='firm')?.document_id;
      if(signed!==cps){
       const link=await db.rpc('rv_link_uploaded_compliance_doc',{p_deal:r.data.id,p_document:cps,p_template_label:'Signed subject removal / unconditional contract',p_additional:false});
       if(link.error)throw new Error('Could not link signed CPS to firm-sale compliance: '+link.error.message);
      }
      directDocuments={signed:cps};
      for(const f of firmDocumentFields.filter(f=>f.key!=='signed'&&(!f.representation||f.representation===editing.representation))){
       const docId=check.data?.find(x=>x.label===f.template&&x.rv_phase==='firm')?.document_id;
       if(!docId)throw new Error('Missing saved document: '+f.label);
       directDocuments[f.key]=docId;
      }
     }
    }
    await reload();await loadStatuses();setSelected(r.data.id);setEditing(null);
    if(directEntry)setPendingDirectSold({id:r.data.id,documents:directDocuments});
    setOfferAttachments({});setSavedOfferAttachmentIds({});setOfferSavingDraft(false);
    notify(directEntry?'All Direct Sold documents saved. Continue with commission, GST, deposit and lawyer contacts; final submission goes to Back Office.':usingOfferUpload?'Accepted Offer saved with required documents. Back Office notified; no approval needed at this stage.':'Transaction saved');
   }catch(err){const message=(err as Error).message||'Could not save the transaction';setSaleSaveError(message);throw err}});
  }
 async function change(status:string,reason=review){if(!active)return;await run(async()=>{
 if(backOffice&&status==='Changes requested'&&!reason.trim())throw new Error('Enter a reason or identify the documents needing corrections.');
 if(backOffice&&status==='Approved'&&active.rv_stage!=='Collapsed'){
  const check=await db.from('deal_requirements').select('label,rv_required,rv_waived,verified,document_id').eq('deal_id',active.id);
  if(check.error)throw check.error;
  const missing=(check.data||[]).filter(r=>r.rv_required!==false&&!r.rv_waived&&(!r.document_id||!r.verified));
  if(missing.length)throw new Error('Verify all required documents or record a justified waiver before approving: '+missing.map(r=>r.label).slice(0,5).join(', '));
 }
 const values=backOffice?{review_status:status,review_notes:reason.trim()}:{review_status:status};const r=await db.from('deal_files').update(values).eq('id',active.id).eq('review_status',active.review_status).select().single();if(r.error)throw r.error;await reload();await loadStatuses();notify(status==='Submitted'?'Submitted to your assigned back-office admin':status)})}
 async function discardDraft(){
  if(!active||backOffice||active.user_id!==userId||active.review_status!=='Draft')return;
  const answer=window.prompt('Delete this unsubmitted draft from your transaction list? Its audit history will be retained. Type DELETE to confirm.');
  if(answer!=='DELETE')return;
  const dealId=active.id;
  await run(async()=>{
   const r=await db.rpc('rv_discard_draft_transaction',{p_deal:dealId});
   if(r.error)throw r.error;
   setSelected(null);
   setDocs([]);
   window.dispatchEvent(new CustomEvent('realvolt:clear-transaction-link'));
   await reload();
   await loadStatuses();
   notify('Draft removed from your transactions. Audit records are retained.');
  });
 }
 async function upload(files:FileList|null,documentLabel=''){if(!active||!files)return;const chosen=Array.from(files);await run(async()=>{for(const f of chosen){if(f.size<1||f.size>20*1024*1024||!/\.(pdf|png|jpe?g|docx?|xlsx?|txt)$/i.test(f.name))throw new Error(f.name+': accepted formats are PDF, image, Word, Excel or TXT (20 MB maximum).');const path=`${userId}/${active.id}/${crypto.randomUUID()}-${f.name.replace(/[^a-zA-Z0-9._-]/g,'_')}`;const u=await db.storage.from('transaction-files').upload(path,f);if(u.error)throw u.error;const r=await db.from('deal_documents').insert({deal_id:active.id,name:documentLabel.trim()?`${documentLabel.trim()} — ${f.name}`:f.name,path}).select().single();if(r.error)throw r.error;setDocs(ds=>[...ds,r.data])}notify('Files attached')})}
 async function removeDocument(d:Doc){if(!active||!window.confirm('Remove '+d.name+' from the active transaction? The original will be retained for audit.'))return;const dealId=active.id;await run(async()=>{const r=await db.rpc('rv_remove_deal_document',{p_deal:dealId,p_document:d.id});if(r.error)throw r.error;setDocs(prev=>prev.filter(x=>x.id!==d.id));setDocumentRevision(n=>n+1);notify('File removed. You can attach a replacement.');})}
 async function open(d:Doc){await run(async()=>{const r=await db.storage.from('transaction-files').createSignedUrl(d.path,120);if(r.error)throw r.error;const a=document.createElement('a');a.href=r.data.signedUrl;a.target='_blank';a.rel='noopener noreferrer';a.click()})}
 async function downloadDocument(d:Doc){
  if(!active||active.rv_stage!=='Archived'&&!linkedListingDocs.some(doc=>doc.id===d.id&&doc.path===d.path))return;
  setExportBusy(true);setExportStatus('');
  try{
   const r=await db.storage.from('transaction-files').download(d.path);
   if(r.error)throw new Error(d.name+': '+r.error.message);
   saveLocalBlob(r.data,downloadName(d.name));
  }catch(e){if(active.rv_stage==='Archived')setExportStatus((e as Error).message);else notify((e as Error).message)}finally{setExportBusy(false)}
 }
 async function downloadClosedZip(){
  if(!active||active.rv_stage!=='Archived'||!backOffice||exportBusy)return;
  setExportBusy(true);setExportStatus('');
  try{
   // The immutable archive manifest lists all classified documents, including closing PDFs.
   // Merge live document rows to accommodate any older archives with incomplete manifests.
   const manifest=archiveManifest.map(f=>({name:f.name,path:f.path,folder:f.phase==='listing'?'Listing Documents':f.phase==='offer'?'Accepted Offer':f.phase==='firm'?'Firm Sale':f.phase==='completion'?'Closing & Accounting':'Other Documents'}));
   const all=[...manifest,...docs.map(f=>({name:f.name,path:f.path,folder:'Sale Documents'})),...linkedListingDocs.map(f=>({name:f.name,path:f.path,folder:'Listing Documents'}))];
   const unique=[...new Map(all.filter(x=>x.path).map(x=>[x.path,x])).values()];
   if(!unique.length)throw new Error('This closed file has no documents available to download.');
   if(unique.length>500)throw new Error('This file has over 500 documents. Download individual files instead.');
   const contents:ArchiveZipFile[]=[];let total=0;
   for(let i=0;i<unique.length;i++){
    const f=unique[i];setExportStatus(`Downloading document ${i+1} of ${unique.length}…`);
    const r=await db.storage.from('transaction-files').download(f.path);
    if(r.error)throw new Error('Cannot export '+f.name+': '+r.error.message+'. No partial ZIP was saved.');
    const bytes=new Uint8Array(await r.data.arrayBuffer());total+=bytes.byteLength;
    if(total>250*1024*1024)throw new Error('Closed file exceeds 250 MB. Please download large documents individually.');
    contents.push({name:`${f.folder}/${f.name}`,data:bytes});
   }
   const label=labelFor(active);
   saveLocalBlob(makeClosedFileZip(contents),`${label}_Closed_File.zip`);
   setExportStatus(`ZIP downloaded (${contents.length} documents). Existing cloud records were not changed.`);
  }catch(e){setExportStatus((e as Error).message)}finally{setExportBusy(false)}
 }

 const commissionSummary=(d:DealInput)=>{try{const c=calculateClosing(d);return <div className="notice"><b>Commission and deposit summary</b><p>Commission: {money(c.commission)} + GST: {money(c.gst)} = {money(c.total)}</p><p>Deposit recorded: {money(c.deposit)} · Held by us: {money(c.held)}</p><p>Proposed our-side retention: {money(c.deducted)} · Proposed balance before other authorized payments: {money(c.remittance)}</p><p>Commission still to be received: {money(c.shortfall)}</p>{c.external&&<p>Deposit held by {d.deposit_brokerage}. No deposit funds are held or remitted by our brokerage.</p>}</div>}catch(e){return <div className="notice">{(e as Error).message}</div>}};
 const refreshFile=async()=>{await reload();await loadStatuses();if(currentSelected){const r=await db.from('deal_documents').select('*').eq('deal_id',currentSelected).order('created_at');if(!r.error){setDocs(r.data);setDocumentRevision(n=>n+1)}}};
 const labelFor=(d:Deal)=>d.transaction_number?`${d.kind==='Listing'?'LST':'SLE'}-${String(d.transaction_number).padStart(6,'0')}`:transactionLabel(d.transaction_number);
 const linked=(d:Deal)=>summaries.some(s=>s.parent_listing_id===d.id&&s.display_status!=='Collapsed');
 const filtered=(backOffice?currentIndex.rows:rows).filter(d=>{
  if(agentFilter&&backOffice&&d.user_id!==agentFilter)return false;
  if(!matchesTransactionReference(d,query)&&!(d.kind==='Listing'&&[d.client_name,d.seller_name,d.mls_number,d.pid].some(v=>String(v||'').toLowerCase().includes(query.trim().toLowerCase()))))return false;
  if(view==='Closed Files'||view==='Closed files')return d.kind==='Sale'&&d.rv_stage==='Archived';
  // Agent-owned archived sales stay visible in All transactions and Sales.
  // Back Office has a separate, dedicated Closed Files view; the review queue
  // below still excludes archived files unless they need actual review.
  const linkedSaleExists=rows.some(child=>child.parent_listing_id===d.id&&!['Collapsed','Archived'].includes(child.rv_stage||''));
  if(!backOffice&&!['Listings','Archive','Expired listings','Terminated listings'].includes(view)&&d.kind==='Listing'&&linkedSaleExists)return false;
  if(backOffice){
   if(view==='Approved')return d.review_status==='Approved'&&d.rv_stage!=='Archived'; // Closed sales belong in Back Office → Closed Files.
   if(view==='Changes requested')return d.review_status==='Changes requested';
   return d.review_status==='Submitted'||(d.kind==='Sale'&&d.rv_stage==='Accepted offer'&&d.review_status==='Draft');
  }
  if(view==='Listings')return d.kind==='Listing'&&(listingFilter==='All statuses'||statusFor(d)===listingFilter);
  if(view==='Expired listings')return d.kind==='Listing'&&statusFor(d)==='Expired';
  if(view==='Terminated listings')return d.kind==='Listing'&&statusFor(d)==='Terminated';
  if(view==='Archive')return ['Expired','Terminated','Collapsed'].includes(statusFor(d))||(d.kind==='Listing'&&statusFor(d)==='Sold');
  if(view==='Sales')return d.kind==='Sale';
  if(view==='Submitted')return d.review_status==='Submitted';
  return !['Expired','Terminated','Collapsed'].includes(statusFor(d))&&!(d.kind==='Listing'&&statusFor(d)==='Sold');
 });
 if(['Commission earned to date','Commission report','Yearly GST report','Deductions & expenses'].includes(view))return <AgentReports userId={userId} view={view}/>;
 return <><div className="headrow"><div><h1>{view==='Closed Files'||view==='Closed files'?'Closed Files':backOffice?'Back Office':'Transactions'}</h1><p>{view==='Closed Files'||view==='Closed files'?'Read-only completed sales and their retained transaction documents.':backOffice?'Review submitted agent files and documents.':'Create a listing, convert it to a sale, or add a sale directly.'}</p></div><div className="actions"><button className="btn" disabled={busy} onClick={()=>{void reload();void loadStatuses();setDocumentRevision(n=>n+1)}}>Refresh</button>{!backOffice&&view!=='Closed Files'&&['Listing','Sale'].map(k=><button key={k} className="btn primary" disabled={busy} onClick={()=>{setSelected(null);beginEdit(fresh(k))}}>＋ Add {k.toLowerCase()}</button>)}</div></div>{error&&<div className="notice" role="alert">{error}</div>}{statusError&&<div className="notice">{statusError}</div>}
 {editing?<form className="panel" autoComplete="off" onSubmit={save} onInvalidCapture={()=>setSaleSaveError('Complete the highlighted required fields before saving.')}><h2>{editing.id?'Edit':'New'} {editing.kind.toLowerCase()}</h2><p className="hint"><b>Transaction number:</b> {editing.id?(rows.find(d=>d.id===editing.id)?labelFor(rows.find(d=>d.id===editing.id)!):'Unassigned'):'Automatically assigned when a brokerage file is saved'}</p>{editing.kind==='Listing'?<ListingForm key={editing.id||'new-listing'} deal={editing} details={listingDetails} expiry={expiry} busy={busy} onDetails={setListingDetails} onExpiry={setExpiry} onChange={patch=>setEditing(old=>old?{...old,...patch}:old)}/>:<div className="crm-form-grid">{['address','mls_number','pid','legal_description','buyer_name','seller_name','cooperating_brokerage','cooperating_agent','cooperating_email','sale_price','contract_date',...(offerOutcome==='direct_sold'?[]:['subject_date']),'deposit_due_date','completion_date','possession_date','adjustment_date'].map(k=><div className="field" key={k}><label htmlFor={'deal-'+k}>{({address:'Property address',client_name:'Seller legal name(s)',pid:'PID',legal_description:'Legal description',contract_date:'Contract acceptance date',possession_date:'Possession date',adjustment_date:'Adjustment date',deposit_due_date:'Deposit due date',cooperating_brokerage:'Cooperating brokerage',cooperating_agent:'Cooperating Realtor',cooperating_email:'Cooperating Realtor email',mls_number:'MLS number',price:'List price (CAD)',sale_price:'Sale price (CAD)',listing_date:'Listing date',subject_date:'Subject removal date',completion_date:'Completion date',buyer_name:'Buyer legal name(s)',seller_name:'Seller legal name(s)'} as Record<string,string>)[k]}</label>{['cooperating_brokerage','cooperating_agent','cooperating_email'].includes(k)?<ManualContactInput id={'deal-'+k} required={k==='cooperating_brokerage'} inputMode={k==='cooperating_email'?'email':'text'} value={String(editing[k as keyof typeof editing]??'')} onChange={text=>setEditing({...editing,[k]:text})}/>:<input id={'deal-'+k} autoComplete="off" required={['address','client_name','listing_date','price','pid','legal_description','sale_price','contract_date','buyer_name','seller_name','cooperating_brokerage'].includes(k)} type={k.includes('price')?'number':k.endsWith('date')?'date':'text'} min={k.includes('price')?'0':undefined} step={k.includes('price')?'.01':undefined} maxLength={500} value={String(editing[k as keyof typeof editing]??'')} onChange={e=>setEditing({...editing,[k]:k.includes('price')?(e.target.value?Number(e.target.value):null):k.endsWith('date')?(e.target.value||null):e.target.value})}/>}</div>)}</div>}{editing.kind==='Sale'&&<><div className="field"><label htmlFor="deal-representation">Our side of the transaction</label><select id="deal-representation" value={editing.representation} disabled={busy||Object.keys(savedOfferAttachmentIds).length>0} onChange={e=>setEditing({...editing,representation:e.target.value as 'listing'|'selling'})}><option value="selling">Selling / buyer side</option><option value="listing">Listing / seller side</option></select></div>{!editing.id&&<fieldset style={{gridColumn:'1 / -1',margin:'12px 0',padding:15,border:'1px solid #cedcd1',borderRadius:11}}>
  <legend style={{fontWeight:800,padding:'0 6px'}}>How is this offer proceeding?</legend>
  <label style={{display:'block',marginBottom:10}}><input type="radio" name="offer-outcome" checked={offerOutcome==='conditional'} onChange={()=>setOfferOutcome('conditional')}/> Accepted Offer — subjects outstanding (no Back Office approval yet)</label>
  <label style={{display:'block'}}><input type="radio" name="offer-outcome" checked={offerOutcome==='direct_sold'} onChange={()=>{setOfferOutcome('direct_sold');setEditing(v=>v?{...v,subject_date:null}:v)}}/> Direct Sold — unconditional / no subjects (continue to firm-sale approval)</label>
 </fieldset>}
 <p className="hint">{offerOutcome==='direct_sold'?'Upload all Direct Sold documents here, then enter commission, GST, deposit and lawyer information. Submit the complete package to Back Office for approval.':'At Accepted Offer, save the required documents and notify Back Office. There is no compliance approval until Subjects Removed.'}</p>
 {(!editing.id||offerSavingDraft||Object.keys(offerAttachments).length>0)&&<fieldset style={{gridColumn:'1 / -1',border:'1px solid #d0ded3',borderRadius:12,padding:15,margin:'12px 0'}}>
  <legend style={{fontWeight:800,padding:'0 6px'}}>{offerOutcome==='direct_sold'?'Direct Sold — all required documents':'Accepted Offer — required documents before saving'}</legend>
  <p className="hint">{offerOutcome==='direct_sold'?'Step 1 of 3 — Upload the complete document package here. No separate subject removal or second CPS upload is required. Approval follows final submission.':'Select these documents now. The file and its documents will be visible in Back Office; approval is not needed until Subjects Removed / Direct Sold. Client IDs remain private.'}</p>
  {(offerOutcome==='direct_sold'?directSaleAttachments(editing.representation):requiredOfferAttachments(editing.representation)).map(field=><div className="field" key={field.label} style={{marginBottom:12}}>
   <label htmlFor={'offer-'+field.label}>{field.title} {field.required&&<strong style={{color:'#a34422'}}>(Required)</strong>}</label>
   <input id={'offer-'+field.label} type="file" accept={field.pdfOnly?'.pdf,application/pdf':'.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt'} multiple={field.multiple} disabled={busy||!!savedOfferAttachmentIds[field.label+'|0']}
    onChange={e=>setOfferAttachments(prev=>({...prev,[field.label]:Array.from(e.target.files||[])}))}/>
   {!!offerAttachments[field.label]?.length&&<small>{offerAttachments[field.label].map(f=>f.name).join(' · ')} {savedOfferAttachmentIds[field.label+'|0']?'— saved':''}</small>}
  </div>)}
 </fieldset>}
 </>}<div className="field"><label htmlFor="deal-notes">Notes</label><textarea id="deal-notes" value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/></div>{saleSaveError&&<p role="alert" className="notice">{saleSaveError}{offerSavingDraft&&' Your saved draft and linked files are retained. Correct the error and retry.'}</p>}<div className="actions"><button className="btn primary" disabled={busy}>{editing.kind==='Sale'&&(!editing.id||offerSavingDraft||Object.keys(offerAttachments).length>0)?(offerOutcome==='direct_sold'?'Save documents & continue to commission →':'Save Accepted Offer + Documents'):'Save transaction'}</button><button type="button" className="btn" disabled={busy} onClick={()=>{setEditing(null);setOfferAttachments({});setSavedOfferAttachmentIds({})}}>Cancel</button></div></form>:active?<section className="panel" style={stageBorder(active)}><button className="btn" disabled={busy} onClick={()=>{setSelected(null);window.dispatchEvent(new CustomEvent('realvolt:clear-transaction-link'))}}>{view==='Closed Files'||view==='Closed files'?'← Closed Files':'← All files'}</button><div className="sectionhead"><div><h2>{labelFor(active)} — {active.address}</h2><p>{active.kind} · {active.client_name}</p><p className="hint"><b>Realtor:</b> {fileOwnerName||"Name not available in agent profile"}</p>{active.parent_listing_id&&<p className="hint">Linked listing: {rows.find(r=>r.id===active.parent_listing_id)?labelFor(rows.find(r=>r.id===active.parent_listing_id)!):active.parent_listing_id}</p>}</div><div className="actions"><span className="badge" style={stageBadge(active)}>{visibleStage(active)}</span><span className="badge">{active.kind==='Sale'&&active.rv_stage==='Accepted offer'&&active.review_status==='Draft'?(active.rv215_direct_entry?'Not submitted':'No approval required'):active.review_status}</span></div></div>

 <div aria-label="Realtor identity throughout transaction" style={{position:'sticky',top:0,zIndex:12,padding:'9px 12px',margin:'12px 0',border:'1px solid #c8d8cc',borderRadius:10,background:'#f4f8f1',display:'flex',gap:12,alignItems:'center',flexWrap:'wrap',boxShadow:'0 2px 8px #183e3214'}}><strong>Realtor: {fileOwnerName||'Agent profile name unavailable'}</strong><span>Transaction: {labelFor(active)} · {active.address}{active.kind==='Sale'?' · '+transactionSide(active.representation):''}</span><span style={{marginLeft:'auto',color:stageColor(active)||undefined,fontWeight:700}}>{visibleStage(active)}</span></div>
 <div className="crm-form-grid">{(active.kind==='Listing'?['mls_number','pid','legal_description','price','listing_date']:['mls_number','pid','legal_description','buyer_name','seller_name','sale_price','contract_date','subject_date','completion_date','rv_firm_date','rv_completed_date']).map(k=><p key={k}><b>{k.replaceAll('_',' ')}:</b> {String(active[k as keyof Deal]??'—')}</p>)}</div><TransactionDepositSummary key={userId+'-'+active.id+'-'+String(backOffice)} deal={active} revision={documentRevision} backOffice={backOffice}/>{(backOffice||active.user_id===userId)&&active.kind==='Sale'&&active.rv_stage==='Sold'&&active.deposit_holder==='our_brokerage'&&['Submitted','Approved','Changes requested'].includes(active.review_status)&&<TransactionTrustReceipt key={active.id} deal={active} office={backOffice} notify={notify} onSaved={refreshFile}/>}{active.kind==='Sale'&&<details style={{marginTop:8,marginBottom:10}}><summary style={{cursor:'pointer'}}>Other brokerage contact (if applicable)</summary><p><b>Cooperating brokerage:</b> {active.cooperating_brokerage||'—'}</p><p><b>Cooperating Realtor:</b> {active.cooperating_agent||'—'}</p></details>}<p style={{whiteSpace:'pre-wrap'}}>{active.notes}</p>{active.review_status==='Changes requested'&&active.review_notes&&<div className="notice">Admin feedback: {active.review_notes}</div>}{!backOffice&&active.user_id===userId&&active.review_status==='Changes requested'&&!['Completed','Archived','Collapsed'].includes(active.rv_stage||'')&&<div id="rv-agent-resubmit-corrections" role="region" aria-label="Resubmit corrected transaction" style={{border:'1px solid #d6c8b1',borderRadius:10,padding:16,margin:'14px 0',background:'#fcfaf5'}}><strong>Changes requested by Back Office</strong><p className="hint">Replace only the requested documents in the correction checklist below, then resubmit this same transaction. It will return to the Submitted review queue and notify your assigned admin.</p><button type="button" className="btn primary" disabled={busy||!requiredReady} onClick={()=>void change('Submitted')}>{busy?'Resubmitting…':'Resubmit changes to Back Office'}</button>{!requiredReady&&<p className="hint">Replace the requested documents before resubmitting.</p>}</div>}
 {!backOffice&&active.kind==='Sale'&&active.rv_stage==='Sold'&&<PostFirmDetails key={active.id} agentName={fileOwnerName} deal={active} office={false} onSaved={refreshFile} notify={notify}/>}
 {!backOffice&&!locked&&active.rv_stage!=='Archived'&&<div className="actions"><button className="btn" disabled={busy} onClick={()=>beginEdit({...active})}>Edit details</button>{active.review_status==='Draft'&&active.user_id===userId&&!active.parent_listing_id&&!linked(active)&&(!active.rv_stage||active.rv_stage==='Accepted offer')&&<button type="button" className="btn" style={{color:'#b42318'}} disabled={busy} onClick={()=>void discardDraft()}>Delete draft</button>}</div>}{active.rv_stage==='Archived'&&<p className="notice" role="status">Closed file — read only. Transaction documents remain available for review and download; changes and payments are locked.</p>}{active.rv_stage==='Archived'&&<div className="actions" style={{margin:'10px 0',alignItems:'center',flexWrap:'wrap'}}>{backOffice&&<button type="button" className="btn primary" disabled={exportBusy||(!docs.length&&!linkedListingDocs.length&&!archiveManifest.length)} onClick={()=>void downloadClosedZip()}>{exportBusy?'Preparing ZIP…':'Download all documents (ZIP)'}</button>}<span className="hint">{backOffice?'Includes available sale, listing and closing PDFs.':'Download individual retained documents below.'} No files are moved or deleted.</span></div>}{exportStatus&&active.rv_stage==='Archived'&&<p className="notice" role="status">{exportStatus}</p>}{!backOffice&&active.kind==='Listing'&&active.user_id===userId&&<ListingSigningPanel key={active.id} dealId={active.id} onCompleted={refreshFile}/>}<details key={active.id+'-documents'} id="rv-file-documents" open={backOffice||undefined} style={{scrollMarginTop:80,marginTop:18,border:'1px solid #cedcd1',borderRadius:11,padding:12}}><summary style={{cursor:'pointer',fontWeight:700,fontSize:17}}>{active.rv_stage==='Archived'?'Closed sale documents':backOffice?'1. Submitted documents':'Documents & uploads'} ({docs.length+(backOffice&&active.rv_stage!=='Archived'?history.groups.reduce((n,g)=>n+g.documents.length,0):0)}) — click to {backOffice?'expand / collapse':'expand'}</summary><p className="hint">{active.rv_stage==='Archived'?'Documents retained with the closed sale. Open to view; changes are disabled.':'The Realtor may add addenda or any additional documents by giving the attachment a name. Back Office still verifies required legal documents.'}</p>{!backOffice&&!locked&&active.review_status!=='Changes requested'&&active.rv_stage!=='Archived'&&<div className="actions" style={{marginTop:14,alignItems:'end'}}><label className="field" style={{flex:1}}>Add another document (name / type)<input aria-label="Custom document name" value={extraDocName} onChange={e=>setExtraDocName(e.target.value)} maxLength={100} placeholder="Addendum, disclosure, other…"/></label><label className="btn" style={{cursor:extraDocName.trim()?'pointer':'not-allowed'}}>＋ Add document<input style={{display:'none'}} type="file" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.txt" disabled={busy||!extraDocName.trim()} onChange={e=>{void upload(e.target.files,extraDocName);e.target.value='';setExtraDocName('')}}/></label></div>}{!backOffice&&!locked&&(active.kind==='Listing'||active.kind==='Sale'&&active.rv_stage==='Accepted offer')&&active.review_status==='Draft'&&active.rv_stage!=='Archived'&&active.brokerage_id&&active.user_id===userId&&<SmartForms key={'forms-'+active.id} brokerageId={active.brokerage_id} deal={active} agentName={fileOwnerName} onTransactionSynced={async()=>{await reload(true);await loadStatuses()}}/>}{backOffice&&active.rv_stage!=='Archived'&&<h4 style={{margin:'12px 0 4px'}}>Current {active.kind==='Listing'?'listing':'sale'} documents ({docs.length})</h4>}{docs.map(d=><div className="draftrow" key={d.id}><span>{d.name}{backOffice&&submittedDocumentStage(d)&&<small className="hint" style={{display:'block'}}>{submittedDocumentStage(d)}</small>}</span><div className="actions"><button className="btn" disabled={busy||exportBusy} onClick={()=>void open(d)}>Open file</button>{active.rv_stage==='Archived'&&<button type="button" className="btn" disabled={exportBusy} onClick={()=>void downloadDocument(d)}>Download</button>}{!['Archived','Collapsed','Expired','Terminated'].includes(statusFor(active))&&!(active.kind==='Listing'&&statusFor(active)==='Sold')&&!backOffice&&!locked&&active.review_status!=='Changes requested'&&d.path.split('/')[0]===userId&&d.id!==active.rv_completion_letter&&<button type="button" className="btn" style={{color:'#b42318'}} disabled={busy} onClick={()=>void removeDocument(d)}>Remove file</button>}</div></div>)}{!docs.length&&<p>No files attached to this record.</p>}
 {backOffice&&active.rv_stage!=='Archived'&&(active.kind==='Listing'||!!active.parent_listing_id)&&<div style={{marginTop:16,borderTop:'1px solid #cedcd1',paddingTop:10}}>
  <h4 style={{margin:'0 0 4px'}}>{active.kind==='Listing'?'Linked sale documents':'Original listing documents'}</h4>
  <p className="hint">Earlier and later submitted documents are shown together here. Related records stay read-only; compliance approval below still applies only to the current file.</p>
  {history.loading&&<p className="hint">Loading related documents…</p>}
  {history.error&&<p role="alert" className="notice">{history.error}</p>}
  {!history.loading&&!history.error&&!history.groups.length&&<p className="hint">No related submitted files available.</p>}
  {history.groups.map(group=><section key={group.id} style={{marginTop:10}}>
   <div className="hint"><b>{group.kind==='Listing'?'Original listing':'Linked sale'}{group.transaction_number?' · '+(group.kind==='Listing'?'LST-':'SLE-')+String(group.transaction_number).padStart(6,'0'):''}</b> · {group.rv_stage||group.review_status}{group.kind==='Sale'&&group.rv_stage==='Accepted offer'&&group.review_status==='Draft'?' · No approval required':''} · {group.documents.length} document(s)</div>
   {group.documents.map(d=><div className="draftrow" key={d.id}><span>{d.name}{submittedDocumentStage(d)&&<small className="hint" style={{display:'block'}}>{submittedDocumentStage(d)}</small>}</span><button type="button" className="btn" disabled={busy||exportBusy} onClick={()=>void open(d)}>Open file</button></div>)}
   {!group.documents.length&&<p className="hint">No documents available to this account.</p>}
  </section>)}
 </div>}{active.rv_stage!=='Archived'&&<>{!backOffice&&<StagedDocumentUpload key={active.id} agentName={fileOwnerName} deal={active} docs={docs} office={false} displayStatus={statusFor(active)} notify={notify} onSaved={refreshFile} onReadyChange={setRequiredReady}/> }{!backOffice&&!locked&&active.kind==='Listing'&&active.review_status==='Draft'&&<><button className="btn primary" disabled={busy||!docs.length||!requiredReady} onClick={()=>void change('Submitted')}>Submit to back office</button><p className="hint">Submission locks this file while your assigned admin reviews it.</p></>}</>}
 
 </details>
 {active.rv_stage==='Archived'&&active.kind==='Sale'&&<p className="hint">Legal completion: {active.rv_completed_date||'—'} · Deposit held by: {active.deposit_holder==='our_brokerage'?'Our brokerage':active.deposit_brokerage||'Other brokerage'} · Financial records remain in Trust &amp; Accounting.</p>}
 {active.kind==='Sale'&&active.parent_listing_id&&(!backOffice||active.rv_stage==='Archived')&&<details style={{marginTop:12,border:'1px solid #cedcd1',borderRadius:11,padding:12}}>
  <summary style={{cursor:'pointer',fontWeight:700,fontSize:17}}>Original listing documents ({linkedListingDocs.length}) — same transaction history</summary>
  <p className="hint">Documents from the linked listing, subject to your brokerage access permissions. These are read-only.</p>
  {linkedListingDocs.map(doc=><div className="draftrow" key={doc.id}><span>{doc.name}</span><div className="actions"><button type="button" className="btn" disabled={busy||exportBusy} onClick={()=>void open(doc)}>Open file</button><button type="button" className="btn" disabled={exportBusy} onClick={()=>void downloadDocument(doc)}>Download</button></div></div>)}
  {!linkedListingDocs.length&&<p className="hint">No linked listing documents are available to your account.</p>}
 </details>}
 {active.kind==='Sale'&&active.rv_stage==='Accepted offer'&&active.rv215_direct_entry&&<p className="notice">Direct Sold draft — complete commission, deposit and lawyer details, then submit the full package for Back Office approval.</p>}
 {active.kind==='Sale'&&active.rv_stage==='Accepted offer'&&!active.rv215_direct_entry&&<p className="notice">Accepted Offer — Back Office is notified, with no approval at this stage. Upload the required CPS, commission disclosure, representation disclosure and applicable ID documents before the firm-sale submission. All accepted-offer and firm-sale documents are verified together after subjects are removed or the offer becomes unconditional.</p>}

 {backOffice&&active.kind==='Sale'&&active.rv_stage==='Sold'&&
  <details style={{marginTop:14,border:'1px solid #cedcd1',borderRadius:11,padding:12}}>
   <summary style={{cursor:'pointer',fontWeight:700,fontSize:17}}>Lawyers, commission, GST & deposit — expand to review</summary>
   <PostFirmDetails key={active.id} agentName={fileOwnerName} deal={active} office={true} onSaved={refreshFile} notify={notify}/>
  </details>}
 
 {backOffice&&active.review_status==='Submitted'&&
  <div aria-label="Back Office document compliance review" style={{marginTop:18}}>
   <h3 style={{fontSize:18,marginBottom:8}}>2. Review compliance & approve</h3>
   <DirectFileReview key={active.id} dealId={active.id} stage={active.rv_stage} agentName={fileOwnerName} docs={docs} revision={documentRevision} busy={busy} review={review} onReviewChange={setReview} onApprove={()=>void change('Approved')} onRequestChanges={reason=>void change('Changes requested',reason)}/>
  </div>}
 {!backOffice&&active.rv_stage!=='Archived'&&!statusError&&<TransactionActions key={active.id} initialDirectSold={(Boolean(active.rv215_direct_entry)||pendingDirectSold?.id===active.id)&&active.rv_stage==='Accepted offer'} initialFirmSaved={pendingDirectSold?.id===active.id?pendingDirectSold.documents:undefined} agentName={fileOwnerName} deal={active} docs={docs} office={false} linked={linked(active)||['Expired','Terminated','Termination pending'].includes(statusFor(active))} notify={notify} reload={refreshFile} onEdit={()=>beginEdit({...active})} onConvert={()=>beginEdit({...fresh('Sale'),address:active.address,mls_number:active.mls_number,pid:active.pid,legal_description:active.legal_description,seller_name:active.seller_name||active.client_name,client_name:active.client_name,representation:'listing',parent_listing_id:active.id})}/>}
 {backOffice&&active.kind==='Sale'&&active.rv_stage==='Sold'&&active.review_status==='Approved'&&
  <section aria-label="CIR and lawyer email step" style={{marginTop:18}}>
   <h3 style={{fontSize:18,margin:'0 0 8px'}}>3. CIR & lawyer email — approved file</h3>
   <p className="hint">Review the CIR and select the uploaded documents to send to each lawyer. You can record confirmed legal completion separately below.</p>
   <ClosingPanel agentName={fileOwnerName} key={active.id+'-'+documentRevision} dealId={active.id} docs={docs} notify={notify} onSaved={refreshFile} onDeliveryAttempted={()=>setEmailHistoryRevision(n=>n+1)}/>
  </section>}
 {backOffice&&active.kind==='Sale'&&active.deposit_holder==='our_brokerage'&&active.rv_stage==='Sold'&&active.review_status==='Approved'&&<TransactionCommissionPayout key={active.id+'-pre'} phase="before" deal={active} agentName={fileOwnerName} docs={docs} notify={notify} onChanged={refreshFile}/>}
 {backOffice&&active.kind==='Sale'&&active.rv_stage==='Sold'&&active.review_status==='Approved'&&
  <section aria-label="Legal completion step" className="panel" style={{marginTop:18}}>
   <h3>4. Legal completion — administrator confirmation</h3>
   <p className="hint">Confirm completion only after receiving the lawyer's confirmation. Enter the actual completion date and attach the lawyer completion letter. CIR emailing is available above but is not required to record legal completion.</p>
   {!statusError&&<TransactionActions key={active.id+'-complete'} agentName={fileOwnerName} deal={active} docs={docs} office={true} linked={linked(active)} notify={notify} reload={refreshFile} onEdit={()=>beginEdit({...active})} onConvert={()=>{}}/>}
  </section>}

 {backOffice&&active.rv_stage==='Completed'&&<TransactionCommissionPayout key={active.id} deal={active} agentName={fileOwnerName} docs={docs} notify={notify} onChanged={refreshFile}/>}
 {backOffice&&(['Approved','Completed'].includes(active.review_status)||(active.kind==='Sale'&&active.rv_stage==='Archived'))&&
  <details id="rv-file-compliance-review" style={{scrollMarginTop:24,marginTop:14,border:'1px solid #cedcd1',borderRadius:11,padding:12}}>
   <summary style={{cursor:'pointer',fontWeight:700,fontSize:17}}>Advanced compliance records — expand</summary>
   {active.rv_stage!=='Archived'&&<DealAdmin agentName={fileOwnerName} kind={active.kind} canAllocate={false} key={active.id+'-'+active.updated_at+'-'+documentRevision} dealId={active.id} status={active.review_status} backOffice={true} docs={docs} defaultCommission={Number(active.representation==='listing'?active.listing_commission:active.selling_commission)} defaultGST={Math.round(Number(active.representation==='listing'?active.listing_commission:active.selling_commission)*Number(active.gst_rate))/100} notify={notify}/>}
   {active.kind==='Sale'&&['Completed','Archived'].includes(active.rv_stage||'')&&<AutomaticCommissionStatement key={active.id} dealId={active.id} stage={active.rv_stage} completionDate={active.rv_completed_date} revision={documentRevision} onSaved={refreshFile}/>}
   {active.kind==='Sale'&&['Sold','Completed','Archived'].includes(active.rv_stage||'')&&<LawyerEmailHistory key={active.id} dealId={active.id} revision={emailHistoryRevision} title="Lawyer email history"/>}
  </details>}
 {backOffice&&active.rv_stage==='Completed'&&<section aria-label="Closing transaction actions" className="panel" style={{marginTop:18}}>
  <h3>Final action — Close / Archive file</h3>
  <p className="hint">Complete commission receipt, authorized payout, and any final compliance checks before closing this transaction.</p>
  {!statusError&&<TransactionActions key={active.id+'-post-completion'} agentName={fileOwnerName} deal={active} docs={docs} office={true} linked={linked(active)} notify={notify} reload={refreshFile} onEdit={()=>beginEdit({...active})} onConvert={()=>{}}/>}
 </section>}
</section>:<><>{backOffice&&<label>Filter by agent<select value={agentFilter} onChange={e=>setAgentFilter(e.target.value)}><option value="">All agents</option>{officeAgents.map(a=><option key={a.user_id} value={a.user_id}>{a.full_name}</option>)}</select></label>}</><input className="search" autoComplete="off" aria-label="Search transactions" placeholder={view==='Listings'?'Search address, seller, MLS, PID or transaction number…':'Search address or transaction number…'} value={query} onChange={e=>setQuery(e.target.value)}/>{view==='Listings'&&<select aria-label="Listing status filter" value={listingFilter} onChange={e=>setListingFilter(e.target.value)}>{['All statuses','Active','Accepted offer','Sold','Expired','Terminated'].map(s=><option key={s}>{s}</option>)}</select>}<section className="panel" style={{marginTop:20}}>{loading?<p>Loading files…</p>:filtered.length?filtered.map(d=><div className="draftrow" key={d.id} style={stageColor(d)?{...stageBorder(d),padding:12}:undefined}><div><button className="text-link" onClick={()=>setSelected(d.id)}>{labelFor(d)} — {d.address}</button>{backOffice&&d.kind==='Sale'&&d.rv_stage==='Accepted offer'&&d.review_status==='Draft'&&<span className="hint">Accepted offer · Info only (no approval) · </span>}<p>{backOffice&&<b>Realtor: </b>}{agentLink(d.user_id)} {backOffice&&!officeAgents.some(a=>a.user_id===d.user_id)?'Agent profile unavailable · ':''}{d.kind}{d.kind==='Sale'?' · '+transactionSide(d.representation):''} · {d.client_name} · <span style={{color:stageColor(d)||undefined,fontWeight:stageColor(d)?700:undefined}}>{visibleStage(d)}</span> · {d.kind==='Sale'&&d.rv_stage==='Accepted offer'&&d.review_status==='Draft'?(d.rv215_direct_entry?'Not submitted':'No approval required'):d.review_status}</p></div><button className="btn" onClick={()=>setSelected(d.id)}>Open</button></div>):<p>{view==='Closed Files'||view==='Closed files'?'No closed files yet. Completed and archived transactions will appear here automatically.':backOffice?'No assigned files in this review queue.':'No transactions in this view. Add a listing or sale to get started.'}</p>}</section></>}
</>;
}



