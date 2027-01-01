'use client';
import {useEffect,useRef,useState} from 'react';
import {PDFDocument} from 'pdf-lib';
import {fillSmartForm,smartFormValues,listingDetailsForDeal,planListingSignatureSpots,isVerifiedMLSContract,missingListingSignatureRoles,cleanSmartFieldMap,reviewDocumentDetails,selectedDocumentPatch,type SmartFormDeal,type SmartFormSource,type SyncDocument,type DocumentReview} from '../lib/rv271-smart-form-prefill';
import {newSignField,type FieldKind,type SignRecipient} from '../lib/signvolt';
import type {SavedDraft,Spot} from './smart-form-editor-122';
import {templateSpots,TEMPLATE_SPOTS_KEY,verifyCustomizablePDF} from '../lib/rv273-smart-template';
import {mergeSigningPDFs,validateFields} from '../supabase/functions/_shared/signvolt/pdf.mjs';
import SmartFormEditor from './smart-form-editor-122';
import {getSupabase} from '../lib/supabase';
type Template={id:string;title:string;category:string;published:boolean};
type StoredKit={updated_at:string;documents:{id:string;title:string;pdf_base64:string;spots:Spot[];field_map?:Record<string,unknown>;category?:string}[]};
type Deal=SmartFormDeal&{id:string;user_id:string;brokerage_id:string|null;updated_at:string;review_status:string;rv_stage?:string|null;representation?:'listing'|'selling'};
type KitDoc=SyncDocument&{id:string;spots?:Spot[];transactionValues?:Partial<Record<SmartFormSource,string>>};
const message=(e:unknown)=>e instanceof Error?e.message:String((e as {message?:string})?.message||e);
export default function SmartForms({brokerageId,deal,agentName,admin=false,onTransactionSynced}:{brokerageId:string;deal?:Deal;agentName?:string;admin?:boolean;onTransactionSynced?:()=>Promise<void>}){
 const db=getSupabase()!;
 const [templateEditor,setTemplateEditor]=useState<{id:string;title:string;bytes:Uint8Array;spots:Spot[];fieldMap:Record<string,unknown>;category:string}|null>(null);
 const [templateTitle,setTemplateTitle]=useState('');
 const [editor,setEditor]=useState<KitDoc[]|null>(null);
 const [detailReview,setDetailReview]=useState<{deal:Deal;result:DocumentReview}|null>(null),[selectedDetails,setSelectedDetails]=useState<Record<string,string>>({});const reviewPanel=useRef<HTMLElement>(null);
 useEffect(()=>{if(detailReview&&!editor)reviewPanel.current?.scrollIntoView({behavior:'smooth',block:'start'})},[detailReview,editor]);
 const [kit,setKit]=useState<StoredKit|null>(null),[kitError,setKitError]=useState('');
 const [pickerOpen,setPickerOpen]=useState(false),[filterCategory,setFilterCategory]=useState(deal?.kind==='Sale'?'Sale':'Listing'),[search,setSearch]=useState(''),[picked,setPicked]=useState<string[]>([]);
 const [selectedFile,setSelectedFile]=useState<File|null>(null),[notice,setNotice]=useState('');
 const [rows,setRows]=useState<Template[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[title,setTitle]=useState(''),[category,setCategory]=useState('Listing'),[pdf,setPdf]=useState(''),[authorized,setAuthorized]=useState(false);
 async function load(){const r=await db.from('rv_smart_forms').select('id,title,category,published').eq('brokerage_id',brokerageId).order('title');if(r.error)throw r.error;setRows(r.data||[])}
 useEffect(()=>{setRows([]);setError('');void load().catch(e=>setError(message(e)))},[brokerageId]);
 useEffect(()=>{let live=true;setKit(null);setKitError('');if(!admin&&deal){void db.from('rv_document_kit_drafts').select('updated_at,documents').eq('deal_id',deal.id).eq('brokerage_id',brokerageId).maybeSingle().then(r=>{if(!live)return;if(r.error)setKitError(r.error.message);else setKit(r.data as StoredKit|null)});}return()=>{live=false}},[deal?.id,brokerageId,admin]);
 async function currentDraft():Promise<Deal>{
  if(!deal)throw new Error('Open a saved transaction first.');
  const auth=await db.auth.getUser();if(auth.error||auth.data.user?.id!==deal.user_id)throw new Error('Only the transaction owner can synchronize its details.');
  const r=await db.from('deal_files').select('*').eq('id',deal.id).eq('user_id',deal.user_id).eq('brokerage_id',brokerageId).is('rv_deleted_at',null).single();if(r.error)throw r.error;
  const latest=r.data as Deal;if(latest.review_status!=='Draft'||latest.rv_stage==='Archived'||latest.kind==='Sale'&&latest.rv_stage!=='Accepted offer')throw new Error('Only an editable listing or accepted-offer draft can synchronize details.');
  return latest;
 }
 async function transactionValues(latest:Deal){
  const b=await db.from('brokerages').select('name,address,email,phone').eq('id',brokerageId).single();if(b.error)throw b.error;
  const terms=latest.kind==='Listing'?await db.from('listing_terms').select('expiry_date').eq('deal_id',latest.id).maybeSingle():null;if(terms?.error)throw terms.error;
  return smartFormValues({...latest,listing_expiry_date:terms?.data?.expiry_date||null},agentName||'',b.data);
 }
 async function prepareReview(docs:SyncDocument[],showEmpty=false):Promise<boolean>{
  const latest=await currentDraft(),result=await reviewDocumentDetails(docs,latest);
  setSelectedDetails({});
  if(result.rows.length||result.warnings.length||showEmpty){setDetailReview({deal:latest,result});return true;}
  setDetailReview(null);setNotice(result.matched?'Document kit saved. Linked transaction details already match.':'Document kit saved. No linked details found. Use Link transaction detail or a configured brokerage form.');return false;
 }
 async function persistKit(drafts:(SavedDraft&{id:string;title:string})[]):Promise<boolean>{
  if(!deal)throw new Error('Open a transaction first.');const auth=await db.auth.getUser();if(auth.error||auth.data.user?.id!==deal.user_id)throw new Error('Only the transaction owner may save drafts.');
  if(drafts.length>20||drafts.reduce((n,d)=>n+d.bytes.length,0)>10*1024*1024)throw new Error('Use up to 20 documents totaling 10 MB.');
  const documents=drafts.map(d=>{let raw='';for(let i=0;i<d.bytes.length;i+=16384)raw+=String.fromCharCode(...d.bytes.subarray(i,i+16384));return {id:d.id,title:d.title,pdf_base64:btoa(raw),spots:d.spots,field_map:cleanSmartFieldMap(d.fieldMap),category:d.category||deal.kind}});
  const updated_at=new Date().toISOString();const r=await db.from('rv_document_kit_drafts').upsert({deal_id:deal.id,user_id:deal.user_id,brokerage_id:brokerageId,documents,updated_at},{onConflict:'deal_id'}).select('updated_at,documents').single();if(r.error)throw r.error;setKit(r.data as StoredKit);setKitError('');
  // Saving the PDF remains independent of the review. A failed extraction
  // never discards the saved document or changes transaction details.
  try{return await prepareReview(drafts);}catch(e){setDetailReview(null);setNotice('Document kit saved. Could not compare details: '+message(e));return false;}
 }
 async function storedDocuments(stored:StoredKit,fill:boolean):Promise<KitDoc[]>{
  const latest=await currentDraft(),values=fill?await transactionValues(latest):undefined;
  return Promise.all(stored.documents.map(async d=>{
   let fieldMap=d.field_map,category=d.category;
   // Older drafts did not retain mappings; use the original accessible
   // template as a fallback without modifying the saved PDF.
   if(!fieldMap||!category){
    const t=await db.from('rv_smart_forms').select('field_map,category').eq('id',d.id).eq('brokerage_id',brokerageId).maybeSingle();
    if(!t.error&&t.data){fieldMap=fieldMap??t.data.field_map;category=category??t.data.category;}
   }
   const map=cleanSmartFieldMap(fieldMap),kind=category||latest.kind,raw=Uint8Array.from(atob(d.pdf_base64),c=>c.charCodeAt(0));
   const result=values?await fillSmartForm(raw,kind,map,values):{bytes:raw};
   const spots=fill?await planListingSignatureSpots(result.bytes,d.spots||[],latest,kind):d.spots;
   return {id:d.id,title:d.title,bytes:result.bytes,spots,fieldMap:map,category:kind,transactionValues:values};
  }));
 }
 async function resumeKit(){if(!kit)return;setEditor(await storedDocuments(kit,true));setPickerOpen(false);}
 async function applyReviewedDetails(){
  if(!detailReview||!deal)throw new Error('No transaction detail review is open.');
  const snapshot=detailReview.deal,patch=selectedDocumentPatch(detailReview.result,selectedDetails,snapshot);
  if(!Object.keys(patch).length)throw new Error('Select at least one proposed change.');
  const auth=await db.auth.getUser();if(auth.error||auth.data.user?.id!==snapshot.user_id||snapshot.id!==deal.id||snapshot.brokerage_id!==brokerageId)throw new Error('Only the transaction owner can apply changes to this draft.');
  if(typeof patch.listing_date==='string'){
   const terms=await db.from('listing_terms').select('expiry_date').eq('deal_id',snapshot.id).maybeSingle();if(terms.error)throw terms.error;
   if(terms.data?.expiry_date&&patch.listing_date>terms.data.expiry_date)throw new Error('The listing date cannot be after the saved listing expiry date. Verify the dates in Edit details.');
  }
  // Compare the exact transaction revision and authorization scope shown in
  // review. Do not overwrite someone else's edit or a submitted/locked file.
  let q=db.from('deal_files').update(patch).eq('id',snapshot.id).eq('user_id',snapshot.user_id).eq('brokerage_id',brokerageId).eq('kind',snapshot.kind).eq('review_status','Draft').eq('updated_at',snapshot.updated_at).is('rv_deleted_at',null);
  if(snapshot.kind==='Sale')q=q.eq('rv_stage','Accepted offer');
  const updated=await q.select('id').maybeSingle();if(updated.error)throw updated.error;
  if(!updated.data)throw new Error('Transaction changed or is locked. Review the saved PDF details again before applying.');
  setDetailReview(null);setSelectedDetails({});setNotice('Selected transaction details updated from the saved PDF. The original document kit is unchanged.');
  try{await onTransactionSynced?.();}catch{setNotice('Transaction details updated. Refresh the transaction page to see the changes.');}
 }
 async function run(fn:()=>Promise<void>){setBusy(true);setError('');setNotice('');try{await fn()}catch(e){setError(message(e))}finally{setBusy(false)}}
 async function inspect(file:File){setPdf('');if(file.size>5*1024*1024)throw new Error('Choose a PDF under 5 MB.');const bytes=new Uint8Array(await file.arrayBuffer());if(new TextDecoder().decode(bytes.slice(0,8)).indexOf('%PDF-')!==0)throw new Error('Choose a valid PDF document.');let protectedPdf=false;try{const doc=await PDFDocument.load(bytes);if(doc.getForm().getFields().some(f=>f.constructor.name==='PDFSignature'))throw new Error('Use an unsigned template without digital signature fields.');}catch(e){if(!/encrypt/i.test(message(e)))throw e;protectedPdf=true;}const base64=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Unable to read PDF.'));reader.readAsDataURL(file);});setPdf(base64);setTitle(old=>old.trim()?old:file.name.replace(/\.pdf$/i,''));setNotice(protectedPdf?'Protected PDF ready to publish unchanged. Agents can download it for permitted form filling in a compatible editor. Automatic filling and signing are not yet supported for this PDF.':'PDF ready to publish. Recognized empty fields will be filled when an agent prepares a transaction.');}
 async function openTemplate(t?:Template){
  let bytes:Uint8Array,fieldMap:Record<string,unknown>={},name:string,kind:string,id:string;
  if(t){const r=await db.from('rv_smart_forms').select('pdf_base64,field_map').eq('id',t.id).eq('brokerage_id',brokerageId).single();if(r.error)throw r.error;bytes=Uint8Array.from(atob(r.data.pdf_base64),c=>c.charCodeAt(0));fieldMap=r.data.field_map||{};name=(t.title.slice(0,186)+' — configured');kind=t.category;id=t.id;}
  else {if(!pdf||!title.trim()||!authorized)throw new Error('Choose an authorized blank PDF and enter a template title.');bytes=Uint8Array.from(atob(pdf),c=>c.charCodeAt(0));name=title.trim();kind=category;id=crypto.randomUUID();}
  await verifyCustomizablePDF(bytes);const { [TEMPLATE_SPOTS_KEY]:_spots,...mappings}=fieldMap;
  setTemplateTitle(name);setTemplateEditor({id,title:name,bytes,spots:templateSpots(fieldMap),fieldMap:mappings,category:kind});
 }
 async function publishTemplate(drafts:(SavedDraft&{id:string;title:string})[]){
  if(!admin||!templateEditor||drafts.length!==1||!templateTitle.trim())throw new Error('Open a brokerage template and enter its title.');
  const d=drafts[0];if(d.id!==templateEditor.id||d.bytes.length>5*1024*1024)throw new Error('Configured template must be under 5 MB.');
  await verifyCustomizablePDF(d.bytes);
  // Reuse the existing admin-only INSERT policy. Publish a new version; never mutate a live template or saved deal kit.
  const checked=await PDFDocument.load(d.bytes),names=new Set(checked.getForm().getFields().map(f=>f.getName()));
  const field_map:Record<string,unknown>=Object.fromEntries(Object.entries(d.fieldMap||{}).filter(([key,value])=>names.has(key)&&typeof value==='string'));
  field_map[TEMPLATE_SPOTS_KEY]=templateSpots({[TEMPLATE_SPOTS_KEY]:d.spots}).filter(s=>s.page<=checked.getPageCount());
  let raw='';for(let i=0;i<d.bytes.length;i+=16384)raw+=String.fromCharCode(...d.bytes.subarray(i,i+16384));
  const r=await db.from('rv_smart_forms').insert({brokerage_id:brokerageId,title:templateTitle.trim(),category:templateEditor.category,pdf_base64:btoa(raw),field_map});if(r.error)throw r.error;
  setTemplateEditor(null);setPdf('');setSelectedFile(null);setAuthorized(false);setTitle('');setNotice('Configured template published. Existing templates and saved transaction kits are unchanged. Retire obsolete versions after review.');
  // A list refresh failure must not invite duplicate publishing.
  try{await load()}catch(e){setError('Template published, but list refresh failed: '+message(e))}
 }
 async function publish(){if(!pdf||!title.trim()||!authorized)throw new Error('Choose an authorized unsigned PDF and title.');const r=await db.from('rv_smart_forms').insert({brokerage_id:brokerageId,title:title.trim(),category,pdf_base64:pdf,field_map:{}});if(r.error)throw r.error;setPdf('');setTitle('');setAuthorized(false);setSelectedFile(null);await load();setNotice('Form published successfully. Agents can now select it in Transactions.')}
 async function openEditor(templates:Template[]){if(!deal)return;if(kit&&!window.confirm('Start a new kit? The existing saved kit remains until you save the new one, which replaces it.'))return;
 const latest=await currentDraft(),values=await transactionValues(latest);
 const docs=await Promise.all(templates.map(async t=>{const r=await db.from('rv_smart_forms').select('pdf_base64,field_map').eq('id',t.id).eq('brokerage_id',brokerageId).eq('published',true).single();if(r.error)throw r.error;const raw=Uint8Array.from(atob(r.data.pdf_base64),c=>c.charCodeAt(0));const result=await fillSmartForm(raw,t.category,r.data.field_map,values);return {id:t.id,title:t.title,bytes:result.bytes,spots:result.protected?[]:await planListingSignatureSpots(result.bytes,templateSpots(r.data.field_map),latest,t.category),fieldMap:cleanSmartFieldMap(r.data.field_map),category:t.category,transactionValues:values,filled:result.filled,protected:result.protected}}));
 setDetailReview(null);setEditor(docs);setPickerOpen(false);const filled=docs.reduce((n,d)=>n+d.filled,0);setNotice(filled+' saved transaction fields filled. Review the form before signing.'+(docs.some(d=>d.protected)?' Protected files are unchanged.':''));
 }
 async function sendKit(drafts:(SavedDraft&{id:string;title:string})[]):Promise<string>{
 if(!deal)throw new Error('Open a saved transaction first.');
 const latest=await currentDraft();
 const auth=await db.auth.getUser();const user=auth.data.user;if(auth.error||!user||user.id!==deal.user_id)throw new Error('Only the transaction owner can send this kit.');
 if(drafts.length>20||drafts.reduce((sum,d)=>sum+d.bytes.length,0)>10*1024*1024)throw new Error('Use up to 20 PDFs totaling 10 MB.');
 // Do not remove or bypass PDF protection. Validate all files before any invitation or database write.
 for(const d of drafts){try{await PDFDocument.load(d.bytes);}catch{throw new Error(d.title+': SignVolt cannot prepare this protected or unsupported PDF. No invitation sent. Download the edited draft for comparison or use an authorized compatible signing PDF.');}}
 const merged=await mergeSigningPDFs(drafts.map(d=>({name:d.title+'.pdf',bytes:d.bytes})));
 if(merged.bytes.length>10*1024*1024)throw new Error('Prepared kit exceeds 10 MB.');
 const roles=['Seller 1','Seller 2','Seller 3','Buyer 1','Buyer 2','Realtor','Managing Broker'].filter(role=>drafts.some(d=>d.spots.some(s=>s.role===role)));
 if(!roles.length||!drafts.some(d=>d.spots.some(s=>['Seller 1','Seller 2','Seller 3','Buyer 1','Buyer 2'].includes(s.role)&&['Signature','Initials'].includes(s.kind))))throw new Error('Place a client signature or initials spot before sending.');
 const recipients:SignRecipient[]=[];const roleIds=new Map<string,string>();
 const recognizedListing=latest.kind==='Listing'&&(await Promise.all(drafts.map(d=>isVerifiedMLSContract(d.bytes)))).some(Boolean);
 const internal=latest.kind==='Listing'&&(recognizedListing||roles.some(role=>role==='Realtor'||role==='Managing Broker'));
 if(internal){
  const missing=missingListingSignatureRoles(latest,drafts.flatMap(d=>d.spots));
  if(missing.length)throw new Error('Place a signature for '+missing.join(', ')+' before sending the listing package. Reopen the verified MLS contract to restore missing automatic signing spots.');
  if(roles.some(r=>r.startsWith('Buyer ')))throw new Error('Use seller, Realtor and managing broker roles for the listing signing package.');
 }
 let parties:{realtor:{id:string;name:string;email:string};broker:{id:string;name:string;email:string}|null}|null=null;
 if(internal){const result=await db.functions.invoke('signvolt',{body:{action:'listing_parties',deal_id:deal.id}});if(result.error||!result.data?.realtor){let reason='Could not verify listing signers. Check your workspace and assigned managing broker.';try{reason=(await result.error?.context?.json()).error||reason}catch{}throw new Error(reason)}parties=result.data;}
 for(const role of roles){
  const assigned=role==='Realtor'?parties?.realtor:role==='Managing Broker'?parties?.broker:null;
  if(internal&&(role==='Managing Broker'||role==='Realtor')&&!assigned)throw new Error('Assign an active, verified managing broker to this Realtor in Agent Management before sending.');
  const listingPeople=listingDetailsForDeal(latest);
  const suggested=deal.kind==='Listing'&&role==='Seller 1'?listingPeople.seller1:deal.kind==='Listing'&&role==='Seller 2'?listingPeople.seller2:deal.kind==='Listing'&&role==='Seller 3'?listingPeople.seller3:role==='Seller 1'?deal.seller_name:role==='Buyer 1'?deal.buyer_name||(deal.kind==='Sale'?deal.client_name:''):role==='Realtor'?agentName||'':'';
  const name=assigned?.name||(role==='Realtor'?(agentName||user.user_metadata?.full_name||user.email):suggested||window.prompt(role+' full name',''));
  if(!name?.trim())throw new Error('Signing request cancelled. No invitation sent.');
  const email=assigned?.email||(role==='Realtor'?user.email:window.prompt(role+' email address',''));
  if(!email?.trim())throw new Error('Signing request cancelled. No invitation sent.');
  const id=crypto.randomUUID();roleIds.set(role,id);
  recipients.push({id,name:name.trim(),email:email.trim().toLowerCase(),order:recipients.length+1,...(assigned?{internal_role:role==='Realtor'?'realtor':'broker',internal_user_id:assigned.id}:{})});
 }
 const kinds:Record<string,FieldKind>={'Signature':'signature','Initials':'initials','Date':'date','Full name':'name'};
 const preparedPDF=await PDFDocument.load(merged.bytes);let offset=0;const fields=drafts.flatMap((d,i)=>{const list=d.spots.map(s=>{const kind=kinds[s.kind];const recipient=roleIds.get(s.role);if(!kind||!recipient)throw new Error('Unassigned signing spot.');const p=preparedPDF.getPage(offset+s.page-1);const f=newSignField(kind,offset+s.page,s.x,s.y,recipient,p.getHeight()/p.getWidth());return s.w!==undefined&&s.h!==undefined?{...f,x:s.x,y:s.y,w:s.w,h:s.h}:f;});offset+=merged.documents[i].pages;return list;});
 validateFields(fields,recipients,offset,internal);
 if(!window.confirm('Send '+drafts.length+' document(s) for sequential signing to:\n'+recipients.map(r=>r.name+' <'+r.email+'>').join('\n')+'\n\nClients receive email invitations. For a listing workflow, after all sellers sign, the Realtor is notified, then the managing broker. The final signed PDF stays with this transaction, and the brokerage can review and email it to the board. A broker signature is not a separate Back Office approval. Confirm the PDF and recipients.'))throw new Error('Signing request cancelled. No invitation sent.');
 const id=crypto.randomUUID(),path=user.id+'/'+id+'/draft/'+crypto.randomUUID()+'.pdf';
 const created=await db.from('sign_envelopes').insert({id,user_id:user.id,deal_id:deal.id,title:((deal.kind==='Listing'?'Listing document kit — ':'Document kit — ')+deal.address).slice(0,200),sequential:true,fields,draft_recipients:recipients});if(created.error)throw created.error;
 // Once a draft exists, direct the user to it for recovery; never create a second request on a retry.
 try{const upload=await db.storage.from('signvolt-files').upload(path,merged.bytes,{contentType:'application/pdf'});if(upload.error)throw upload.error;const update=await db.from('sign_envelopes').update({source_path:path,documents:merged.documents}).eq('id',id).eq('status','Draft').select('id').single();if(update.error)throw update.error;
 const result=await db.functions.invoke('signvolt',{body:{action:'send',envelope_id:id}});if(result.error){let reason=result.error.message;try{reason=(await result.error?.context?.json()).error||reason}catch{}throw new Error(reason);}if(result.data?.status!=='Sent')throw new Error(result.data?.error||'Send status not confirmed');return 'Signing request created. Client invitations accepted: '+String(result.data.sent??0)+'; failed: '+String(result.data.failed??0)+'. Internal signers will be notified in RealVolt when their turn arrives.';
 }catch(e){return 'Request '+id+' was created, but delivery or preparation was not confirmed: '+message(e)+'. Open SignVolt to inspect the existing request before retrying.';}
 }
 async function download(t:Template, signing=false){if(!deal)return;const [r,values]=await Promise.all([db.from('rv_smart_forms').select('pdf_base64,field_map').eq('id',t.id).eq('brokerage_id',brokerageId).eq('published',true).single(),transactionValues(deal)]);if(r.error)throw r.error;const raw=Uint8Array.from(atob(r.data.pdf_base64),c=>c.charCodeAt(0));const result=await fillSmartForm(raw,t.category,r.data.field_map,values);if(result.protected&&signing)throw new Error('Protected PDF cannot be prepared for signing. Use an authorized compatible editor.');const bytes=result.bytes;setNotice(result.protected?'Protected original downloaded unchanged.':result.filled?result.filled+' empty fields filled. Review all fields before signing.':'No empty recognized fields filled. Complete remaining information manually.');if(signing){
 if(!confirm('Create a linked SignVolt draft? Only proceed if the PDF is complete or you will add remaining fields in SignVolt. Existing PDF fields will be flattened. No invitations will be sent yet.'))return;
 const merged=await mergeSigningPDFs([{name:t.title+'.pdf',bytes}]);
 if(merged.bytes.length>10*1024*1024)throw new Error('Signing PDF must be under 10 MB.');
 const auth=await db.auth.getUser();if(auth.error||auth.data.user?.id!==deal.user_id)throw new Error('Only the transaction owner may prepare this signing draft.');
 const id=crypto.randomUUID();const path=deal.user_id+'/'+id+'/draft/'+crypto.randomUUID()+'.pdf';
 const created=await db.from('sign_envelopes').insert({id,user_id:deal.user_id,deal_id:deal.id,title:(t.title+' — '+deal.address).slice(0,200)});if(created.error)throw created.error;
 const uploaded=await db.storage.from('signvolt-files').upload(path,merged.bytes,{contentType:'application/pdf'});if(uploaded.error)throw new Error('An empty signing draft was created. Open SignVolt to retry document upload: '+uploaded.error.message);
 const updated=await db.from('sign_envelopes').update({source_path:path,documents:merged.documents}).eq('id',id).eq('status','Draft').select('id').single();if(updated.error)throw new Error('Draft created, but document linking failed. Open SignVolt to retry: '+updated.error.message);
 setNotice('Linked signing draft created. Open SignVolt → Drafts to add recipients, review the document, place signing fields and send.');return;
 }const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));const a=document.createElement('a');a.href=url;a.download=t.title.replace(/[^a-z0-9 _-]/gi,'_')+' - draft.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 if(!admin){
 const available=rows.filter(t=>t.published);
 const visible=available.filter(t=>(filterCategory==='All'||t.category===filterCategory)&&t.title.toLowerCase().includes(search.trim().toLowerCase()));
 const selected=available.filter(t=>picked.includes(t.id));
 return <div style={{margin:'12px 0'}}>{editor&&<SmartFormEditor documents={editor} onClose={()=>setEditor(null)} onPersist={persistKit} onSend={sendKit}/>}<button type="button" className="btn primary" disabled={busy} onClick={()=>setPickerOpen(v=>!v)} aria-expanded={pickerOpen}>{pickerOpen?'Close forms library':'+ Add from Forms'}</button>
 {error&&<p role="alert" className="notice" style={{color:'#9b3425'}}>{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
 {kitError&&<p role="alert" className="notice">Saved kits unavailable: {kitError}</p>}{kit&&<section style={{border:'1px solid #cedcd1',borderRadius:12,padding:16,marginTop:12}}><h3>Saved Document Kit</h3><p className="hint">Draft · {kit.documents.length} document(s) · Saved {new Date(kit.updated_at).toLocaleString()}</p>{kit.documents.map(d=><p key={d.id}>{d.title}</p>)}<button type="button" className="btn primary" disabled={busy||!!editor} onClick={()=>void run(resumeKit)}>Continue Editing</button><button type="button" className="btn" disabled={busy||!!editor} onClick={()=>void run(async()=>{await prepareReview(await storedDocuments(kit,false),true)})}>Review saved PDF details</button></section>}{detailReview&&!editor&&<section ref={reviewPanel} aria-label="Review transaction details" style={{border:'1px solid var(--rv-ui-line,#d8dfe7)',borderRadius:12,padding:16,marginTop:12,scrollMarginTop:20,background:'var(--rv-ui-soft,#f0f3f6)'}}>
  <h3>Review transaction details from the PDF</h3><p className="hint">The document kit is saved. Select only the changes you have verified against the contract. Nothing is applied automatically.</p>
  {detailReview.result.rows.map(row=><fieldset key={row.source} style={{border:'1px solid var(--rv-ui-line,#d8dfe7)',borderRadius:8,background:'white',padding:12,margin:'10px 0',minWidth:0}}><legend><strong>{row.source}</strong></legend>
   <div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',marginBottom:8}}><b>Current:</b> {row.current||'Not set'}</div>
   {row.conflict&&<p role="status" className="hint">More than one value was found. Choose only the correct one.</p>}
   <label style={{display:'flex',gap:8,alignItems:'start',marginBottom:6}}><input type="radio" name={'rv275-'+row.source} checked={!selectedDetails[row.source]} onChange={()=>setSelectedDetails(old=>({...old,[row.source]:''}))}/> Keep current value</label>
   {row.choices.map(choice=><label key={choice.key} style={{display:'flex',gap:8,alignItems:'start',padding:'6px 0',overflowWrap:'anywhere'}}><input type="radio" name={'rv275-'+row.source} checked={selectedDetails[row.source]===choice.key} onChange={()=>setSelectedDetails(old=>({...old,[row.source]:choice.key}))}/><span style={{flex:1,whiteSpace:'pre-wrap'}}>{choice.value}<small style={{display:'block',color:'var(--rv-ui-muted,#627080)'}}>{choice.documents.join(', ')}</small></span></label>)}
  </fieldset>)}
  {detailReview.result.warnings.map(w=><p key={w} role="status" className="hint">{w}</p>)}
  {!detailReview.result.rows.length&&<p role="status">{detailReview.result.matched?'No changed transaction details were found.':'No readable linked transaction details were found. Open the kit and link the appropriate fields, or configure a reusable brokerage form.'}</p>}
  <div className="actions"><button type="button" className="btn primary" disabled={busy||!Object.keys(selectedDocumentPatch(detailReview.result,selectedDetails,detailReview.deal)).length} onClick={()=>void run(applyReviewedDetails)}>Apply selected changes</button><button type="button" className="btn" disabled={busy} onClick={()=>{setDetailReview(null);setSelectedDetails({});setNotice('Document kit kept. Transaction details were not changed.')}}>Keep existing details</button></div>
 </section>}{pickerOpen&&<section aria-label="Brokerage forms library" style={{border:'1px solid #cedcd1',borderRadius:12,padding:16,marginTop:12}}><h3>Brokerage Forms Library</h3><div className="crm-form-grid"><label className="field">Category<select value={filterCategory} onChange={e=>setFilterCategory(e.target.value)}>{['All','Listing','Sale','General'].map(c=><option key={c} value={c}>{c==='Sale'?'Purchase & Sale':c}</option>)}</select></label><label className="field">Search forms<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search forms…"/></label></div>
 {visible.map(t=><label key={t.id} style={{display:'flex',alignItems:'center',gap:10,padding:'10px 0',borderBottom:'1px solid #e3e9e4'}}><input type="checkbox" checked={picked.includes(t.id)} onChange={e=>setPicked(old=>e.target.checked?[...old,t.id]:old.filter(id=>id!==t.id))}/><span>{t.title} <small className="hint">({t.category})</small></span></label>)}{!visible.length&&<p className="hint">No published forms match this category or search.</p>}
 <p className="hint">{selected.length} selected.</p><div className="actions"><button type="button" className="btn primary" disabled={busy||!selected.length||!!editor} onClick={()=>void run(()=>openEditor(selected))}>Open Document Kit</button></div></section>}</div>;
 }
 return <section className="panel">{admin&&templateEditor&&<SmartFormEditor documents={[templateEditor]} templateMode templateTitle={templateTitle} onTemplateTitleChange={setTemplateTitle} onClose={()=>setTemplateEditor(null)} onPersist={publishTemplate}/>}<div className="sectionhead"><div><h2>{admin?'Smart Forms Library':'Add Forms'}</h2><p>{admin?'Publish authorized unsigned brokerage-ready PDFs, including prefilled office information.':'Prepare compatible prefilled drafts or download protected originals from your brokerage library.'}</p></div></div>{error&&<p role="alert" className="notice" style={{color:"#9b3425"}}>{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}{admin&&<><div className="field"><label>Brokerage PDF<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={e=>{const file=e.target.files?.[0]||null;setSelectedFile(file);setPdf('');setAuthorized(false);setError('');setNotice('');e.target.value=''}}/></label>{selectedFile&&<p className="hint">Selected: {selectedFile.name}</p>}</div><div className="field"><label>Form title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={200}/></label></div><div className="field"><label>Category<select value={category} onChange={e=>setCategory(e.target.value)}>{['Listing','Sale','General'].map(c=><option key={c}>{c}</option>)}</select></label></div><div className="actions"><button type="button" className="btn primary" disabled={busy||!selectedFile} onClick={()=>{if(selectedFile)void run(async()=>{await inspect(selectedFile)})}}>{busy?'Processing…':'Upload PDF'}</button></div><p className="hint">Choose a file and click Upload PDF. Configure Fillable Fields to link printed blanks to transaction details once for everyone in the brokerage.</p>{pdf&&<><label><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/> I have permission to publish this unsigned template in RealVolt and have checked that it contains no private client data or unintended agent-specific terms.</label><div className="actions"><button type="button" className="btn primary" disabled={busy||!authorized||!title.trim()} onClick={()=>void run(publish)}>Save &amp; Publish Form</button><button type="button" className="btn primary" disabled={busy||!authorized||!title.trim()||!!templateEditor} onClick={()=>void run(()=>openTemplate())}>Configure Fillable Fields</button></div></>}</>}{rows.filter(t=>admin||t.published&&(t.category===deal?.kind||t.category==='General')).map(t=><div className="draftrow" key={t.id}><div><b>{t.title}</b><p className="hint">{t.category} · {t.published?'Published':'Retired'}</p></div>{admin?<div className="actions"><button type="button" className="btn primary" disabled={busy||!!templateEditor} onClick={()=>void run(()=>openTemplate(t))}>Customize copy</button><button type="button" className="btn" disabled={busy} onClick={()=>void run(async()=>{const r=await db.from('rv_smart_forms').update({published:!t.published}).eq('id',t.id).eq('brokerage_id',brokerageId);if(r.error)throw r.error;await load()})}>{t.published?'Retire':'Republish'}</button></div>:<div className="actions"><button type="button" className="btn" disabled={busy} onClick={()=>void run(()=>download(t))}>Prepare / Download PDF</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void run(()=>download(t,true))}>Create SignVolt Draft</button></div>}</div>)}{!admin&&<p className="hint">Existing template values are preserved. Recognized empty fields are filled from this transaction. Review and finish the draft in a PDF editor, then upload it to SignVolt, or create a linked signing draft for a compatible PDF. This update does not send or submit documents automatically.</p>}</section>
}


