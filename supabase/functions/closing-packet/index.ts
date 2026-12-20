import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
async function brokerageClosingMail(token:string,body:Record<string,unknown>){
 const origin=Deno.env.get('RV_MAIL_ORIGIN'),secret=Deno.env.get('RV_MAIL_BRIDGE_SECRET');if(!origin||!secret)throw new Error('Configure RealVolt Mail bridge');
 const r=await fetch(origin.replace(/\/$/,'')+'/api/rv-mail/brokerage/closing/',{method:'POST',headers:{'Content-Type':'application/json','x-rv-mail-secret':secret,Authorization:'Bearer '+token},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});const data=await r.json();if(!r.ok)throw new Error(data.error||'Brokerage mail unavailable');return data;
}
import {packetTexts,calculateClosing} from '../_shared/calculations.mjs';
import {textPDF} from '../_shared/pdf.mjs';
import {closingBrand,closingInlineLogo,renderClosingEmail} from '../_shared/closing-brand-218.mjs';
import {closingLetterheadPDF} from '../_shared/closing-letterhead-218.mjs';
import {closingPacketPath,closingPacketMetadata,storeClosingPacket,sha256Hex,base64Bytes,MAX_ATTACHMENTS_BYTES,closingDocumentReview,validClosingAttachment,closingAttachmentFilename} from '../_shared/closing-packet-217.mjs';
function deliveryDbError(stage:string,error:unknown){
 const value=error as {code?:unknown};
 const code=typeof value?.code==='string'&&/^[A-Z0-9]{5,12}$/.test(value.code)?value.code:'DB_ERROR';
 console.error('Closing delivery database error',{stage,code});
 throw new Error(`Closing delivery ${stage} failed (${code}); email was not submitted by this request`);
}
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const reply=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{...cors,'Content-Type':'application/json'}});
const base64=(bytes:Uint8Array)=>{const parts:string[]=[];for(let i=0;i<bytes.length;i+=0x8000)parts.push(String.fromCharCode(...bytes.subarray(i,i+0x8000)));return btoa(parts.join(''))};
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return reply({error:'POST required'},405);
 try{
 const token=req.headers.get('Authorization')?.replace(/^Bearer /i,'');if(!token)return reply({error:'Sign in required'},401);
 const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const auth=await db.auth.getUser(token);if(auth.error||!auth.data.user)return reply({error:'Invalid session'},401);const actorId=auth.data.user.id;
 const body=await req.json();if(!['preview','send','commission_statement'].includes(body.action)||(body.action!=='commission_statement'&&!['buyer','seller'].includes(body.side)))return reply({error:'Invalid action or lawyer side'},400);
 const deal=await db.from('deal_files').select('*').eq('id',body.deal_id).single();if(deal.error)return reply({error:'Transaction unavailable'},404);const d=deal.data;
 const member=await db.from('brokerage_members').select('*').eq('user_id',auth.data.user.id).single();
 const owner=await db.from('brokerage_members').select('*').eq('user_id',d.user_id).single();
 const assignment=await db.from('transaction_reviewers').select('admin_id').eq('agent_id',d.user_id).single();
 if(member.error||owner.error||assignment.error||member.data.role!=='admin'||member.data.brokerage_id!==d.brokerage_id||owner.data.brokerage_id!==d.brokerage_id||assignment.data.admin_id!==auth.data.user.id)return reply({error:'Only the assigned admin in this brokerage can prepare or send closing documents'},403);
 if(d.rv_deleted_at||d.kind!=='Sale'||!['Sold','Completed'].includes(d.rv_stage)||d.review_status!=='Approved')return reply({error:'Approve the firm sale before preparing closing documents'},409);
 if(body.action==='commission_statement'){
  if(d.rv_stage!=='Completed'||!d.rv_funds_verified||!d.rv_completion_letter||!d.rv_completed_date||d.rv_deleted_at)return reply({error:'Confirm legal completion and actual commission receipt first'},409);
  const result=await db.from('agent_payouts').select('id,deal_id,brokerage_id,profile_id,gross,gst,deductions,net,status,paid_date,payment_reference,ledger_id').eq('deal_id',d.id).eq('brokerage_id',d.brokerage_id).maybeSingle();
  if(result.error)throw result.error;const p=result.data;
  if(!p||p.status!=='Paid')return reply({status:'awaiting_payment'});
  if(!p.paid_date||!p.ledger_id)return reply({error:'Recorded payout is missing a payment date or accounting entry'},409);
  const agent=await db.from('office_agents').select('full_name').eq('id',p.profile_id).eq('brokerage_id',d.brokerage_id).eq('user_id',d.user_id).single();if(agent.error)throw agent.error;
  const brokerage=await db.from('brokerages').select('name').eq('id',d.brokerage_id).single();if(brokerage.error)throw brokerage.error;
  const path=`rv-system/${d.id}/completion/commission-${p.id}.pdf`;
  const existing=await db.from('deal_documents').select('id').eq('deal_id',d.id).eq('path',path).maybeSingle();if(existing.error)throw existing.error;
  const cad=(n:unknown)=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(Number(n));
  const lines=['REALVOLT | PRIVATE BROKERAGE RECORD','INTERNAL COMMISSION PAYABLE STATEMENT','',`Brokerage: ${brokerage.data.name}`,`Realtor: ${agent.data.full_name}`,`Property: ${d.address}`,`Transaction: ${d.transaction_number||d.id}`,`Legal completion: ${d.rv_completed_date||'-'}`,'',`Agent commission: ${cad(p.gross)}`,`GST: ${cad(p.gst)}`,`Deductions: ${cad(p.deductions)}`,`Net payment recorded: ${cad(p.net)}`,'',`Payment date: ${p.paid_date}`,`Payment reference: ${p.payment_reference||'-'}`,`Payout ID: ${p.id}`,'','Confidential - for this brokerage and assigned agent only.','Figures reflect the recorded payout; not confirmation of bank clearance.'];
  if(!existing.data){
   const bytes=await textPDF(lines.join('\n'),`${p.paid_date}T00:00:00Z`);
   const uploaded=await db.storage.from('transaction-files').upload(path,bytes,{contentType:'application/pdf',upsert:false});
   if(uploaded.error){const already=await db.storage.from('transaction-files').download(path);if(already.error)throw uploaded.error;}
  }
  const registered=await db.rpc('rv099_register_statement',{p_deal:d.id,p_actor:auth.data.user.id,p_payout:p.id});if(registered.error)throw registered.error;
  return reply({status:'saved',document_id:registered.data,created:!existing.data});
 }
 const b=await db.from('brokerages').select('*').eq('id',d.brokerage_id).single();if(b.error)throw b.error;
 const extra=String(body.instructions||'').trim();if(extra.length>8000)return reply({error:'Instructions are too long'},400);
 const template=await db.from('office_document_templates').select('*').eq('brokerage_id',d.brokerage_id).maybeSingle();if(template.error)throw template.error;
 const connected=await brokerageClosingMail(token,{action:'lookup',deal_id:d.id});
 const brandResult=await db.rpc('rv188_mail_brand',{p_brokerage:d.brokerage_id});if(brandResult.error)throw new Error('Brokerage branding unavailable');
 const brand=closingBrand(b.data,brandResult.data,connected.email);
 const texts=packetTexts(d,{...b.data,...template.data,name:brand.name,address:brand.address.join('\n'),email:brand.email,phone:brand.phone,manager_name:brand.manager},body.side,extra),recipient=d[body.side+'_lawyer'];
 const attachments=[];for(const [name,text] of Object.entries(texts))attachments.push({filename:name==='cir'?'Commission_Instruction_Report.pdf':'Letter_to_Complete.pdf',content:base64(await closingLetterheadPDF(text as string,brand))});
 // Generate a transaction-specific receipt from the actual posted ledger, not a contractual amount or raw cheque image.
 let trustReceiptIncluded=false;
 if(d.deposit_holder==='our_brokerage'&&Number(d.deposit_amount)>0){
  if(!d.rv105_receipt_ledger_id)return reply({error:'Record and link the actual Trust receipt for this sale before preparing the lawyer package.'},409);
  const lr=await db.from('office_ledger').select('id,account_id,amount,entry_date,reverses_id').eq('id',d.rv105_receipt_ledger_id).eq('deal_id',d.id).eq('brokerage_id',d.brokerage_id).single();
  if(lr.error||!lr.data||lr.data.reverses_id||Number(lr.data.amount)!==Number(d.deposit_amount)||Number(lr.data.amount)<=0)return reply({error:'The recorded Trust receipt is unavailable or does not match the saved deposit. Review accounting before sending.'},409);
  const reversal=await db.from('office_ledger').select('id').eq('reverses_id',lr.data.id).limit(1);if(reversal.error)throw reversal.error;if(reversal.data.length)return reply({error:'The Trust receipt was reversed. Review accounting before sending.'},409);
  const bank=await db.from('office_bank_accounts').select('id').eq('id',lr.data.account_id).eq('brokerage_id',d.brokerage_id).eq('kind','Trust').single();if(bank.error)return reply({error:'The receipt is not linked to a Trust account in this brokerage.'},409);
  const cad=(n:unknown)=>new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(Number(n));
  const c=calculateClosing(d);
  const release=d.rv108_lawyer_release_id?await db.from('office_ledger').select('amount,entry_date,reverses_id').eq('id',d.rv108_lawyer_release_id).eq('deal_id',d.id).eq('brokerage_id',d.brokerage_id).eq('account_id',lr.data.account_id).single():null;
  if(release?.error)throw release.error;
  if(release?.data){const rev=await db.from('office_ledger').select('id').eq('reverses_id',d.rv108_lawyer_release_id).limit(1);if(rev.error)throw rev.error;if(rev.data.length||release.data.reverses_id||Number(release.data.amount)!==-c.remittance/100)return reply({error:'Recorded lawyer disbursement differs from current proposed instructions. Review the ledger before sending.'},409);}
  const receiptText=['REALVOLT | BROKERAGE TRUST DEPOSIT RECEIPT','',`Brokerage: ${b.data.name}`,`Property: ${d.address}`,`Transaction reference: ${d.id}`,`Receipt reference: ${lr.data.id}`,`Date received (recorded): ${lr.data.entry_date}`,`Client deposit received: ${cad(lr.data.amount)}`,'Account type: Brokerage Trust',`Proposed commission retained pending legal completion: ${cad(c.deducted/100)}`,`Proposed balance payable to lawyer: ${cad(c.remittance/100)}`,release?.data?`Recorded lawyer disbursement: ${cad(-Number(release.data.amount))} on ${release.data.entry_date}`:'No lawyer disbursement is certified by this receipt.', '', 'This receipt reflects the brokerage’s recorded client deposit. It is not a bank-issued confirmation of clearance, reconciliation or current availability of funds.','No private bank account or cheque details are included.'].join('\n');
  attachments.push({filename:'Trust_Deposit_Receipt.pdf',content:base64(await textPDF(receiptText,`${lr.data.entry_date}T00:00:00Z`))});trustReceiptIncluded=true;
 }
 const generatedCount=attachments.length;
 const additionalInfo:{filename:string;bytes:number;document_id:string}[]=[];
 const ids=Array.isArray(body.document_ids)?[...new Set(body.document_ids.map(String))].sort():[];if(ids.length>20)return reply({error:'Select up to 20 additional files'},400);
 const inlineLogo=closingInlineLogo(brand);
 let total=attachments.reduce((n,a)=>n+base64Bytes(a.content),0)+(inlineLogo?base64Bytes(inlineLogo.content):0);if(total>MAX_ATTACHMENTS_BYTES)return reply({error:'Email attachments must total 10 MB or less'},400);
 // Fetch all document metadata once, validate the exact selected files and download concurrently in small batches.
 const selected=ids.length?await db.from('deal_documents').select('id,name,path').eq('deal_id',d.id).in('id',ids):{data:[],error:null};
 if(selected.error||selected.data.length!==ids.length)return reply({error:'A selected attachment is not part of this transaction'},400);
 const requirements=ids.length?await db.from('deal_requirements').select('document_id,label,verified').eq('deal_id',d.id).in('document_id',ids):{data:[],error:null};
 if(requirements.error)return reply({error:'Unable to read document review status'},400);
 const acknowledged=new Set(Array.isArray(body.confirmed_document_ids)?body.confirmed_document_ids.map(String):[]);
 const files=ids.map(id=>selected.data.find(doc=>doc.id===id)!);
 for(const doc of files){
  const state=closingDocumentReview(doc,requirements.data.filter(r=>r.document_id===doc.id));
  if(state.generated)return reply({error:'Generated closing or internal payout records are not supporting uploads'},400);
  if(!state.kind)return reply({error:'Convert '+doc.name+' to PDF before emailing'},400);
  if(state.needsConfirmation&&!acknowledged.has(doc.id))return reply({error:'Confirm that '+doc.name+' is appropriate to share with this lawyer'},400);
 }
 for(let index=0;index<files.length;index+=3){
  const batch=files.slice(index,index+3);
  const downloads=await Promise.all(batch.map(doc=>db.storage.from('transaction-files').download(doc.path)));
  for(const [i,file] of downloads.entries()){
   const doc=batch[i];if(file.error||!file.data)return reply({error:'Unable to retrieve '+doc.name+'; email was not sent'},400);
   total+=file.data.size;if(total>MAX_ATTACHMENTS_BYTES)return reply({error:'Attachment '+doc.name+' brings the email to '+(total/1048576).toFixed(2)+' MB. The combined limit is 10 MB, including the generated documents and logo.'},400);
   const bytes=new Uint8Array(await file.data.arrayBuffer());if(!validClosingAttachment(doc.name,bytes))return reply({error:'Attachment '+doc.name+' is not a valid supported PDF, image or short text file. Replace it before emailing.'},400);
   const filename=closingAttachmentFilename(doc.name,attachments.map(a=>a.filename));
   additionalInfo.push({filename,bytes:bytes.byteLength,document_id:doc.id});attachments.push({filename,content:base64(bytes)});
  }
 }
 const mailbox=(v:unknown)=>typeof v==='string'&&/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(v);
 if(!mailbox(recipient.email))return reply({error:'The saved lawyer email must contain one valid email address'},400);
 const rendered=renderClosingEmail(brand,recipient.name,d.address,trustReceiptIncluded,attachments.map(a=>a.filename));
 const payload={from:connected.email,reply_to:connected.email,to:[recipient.email],subject:`${d.address} — CIR and completion instructions`,text:rendered.text,html:rendered.html,inline_logo:rendered.inlineLogo,attachments};
 const canonical=new TextEncoder().encode(JSON.stringify(payload)),hash=await sha256Hex(canonical);
 if(body.action==='preview')return reply({recipient:{name:recipient.name,email:recipient.email,side:body.side},attachments:attachments.slice(0,generatedCount),cir:texts.cir,letter:texts.letter,preview_hash:hash,additional_files:ids.length,subject:payload.subject,sender:payload.from,reply_to:payload.reply_to||'',text:payload.text,email_brand:{name:brand.name,address:brand.address,color:brand.color,logo:brand.logo,mime:brand.mime},attachment_names:attachments.map(a=>a.filename),attachment_info:[...attachments.slice(0,generatedCount).map(a=>({filename:a.filename,bytes:base64Bytes(a.content)})),...additionalInfo],total_attachment_bytes:total,attachment_limit_bytes:MAX_ATTACHMENTS_BYTES,opposing_lawyer_missing:['name','firm','address','email','phone'].filter(k=>!String(d[(body.side==='buyer'?'seller':'buyer')+'_lawyer']?.[k]||'').trim())});
 if(body.preview_hash!==hash)return reply({error:'The file or recipients changed. Preview the documents again before sending.'},409);
 const requestKey=`closing/${d.id}/${body.side}/${hash}`;
 const existing=await db.from('closing_deliveries').select('status,provider_id').eq('request_key',requestKey).maybeSingle();if(existing.error)deliveryDbError('lookup',existing.error);
 // Archive only the exact generated PDFs accepted by the provider. A repeated
 // request repairs a failed archive without re-sending the email.
 async function archiveAccepted(){
  try{
   for(const [index,kind] of ['cir','letter'].entries()){
    const a=attachments[index];if(!a)throw Error('Generated PDF unavailable');
    const bytes=Uint8Array.from(atob(a.content),c=>c.charCodeAt(0));const digest=await sha256Hex(bytes);
    const path=`rv-system/${d.id}/closing/${body.side}/${kind}/${digest}.pdf`;
    const stored=await db.storage.from('transaction-files').upload(path,bytes,{contentType:'application/pdf',upsert:false});
    if(stored.error){const prior=await db.storage.from('transaction-files').download(path);if(prior.error||await sha256Hex(await prior.data.arrayBuffer())!==digest)throw Error('Generated PDF could not be saved')}
    const registered=await db.rpc('rv219_register_closing_pdf',{p_deal:d.id,p_actor:actorId,p_request:requestKey,p_kind:kind,p_digest:digest});
    if(registered.error)throw registered.error;
   }
   return null;
  }catch(e){console.error('Accepted closing PDF archival failed',e);return 'Email accepted, but automatic PDF filing needs attention. Check history and retry the identical reviewed packet to repair filing without another email.'}
 }
 if(existing.data?.status==='accepted')return reply({status:'accepted',id:existing.data.provider_id,duplicate:true,archive_warning:await archiveAccepted()});
 if(!existing.data){
  const path=closingPacketPath(d.brokerage_id,d.id,body.side,hash);
  await storeClosingPacket(db,path,hash,canonical);
  const log=await db.from('closing_deliveries').insert({deal_id:d.id,brokerage_id:d.brokerage_id,side:body.side,recipient_email:recipient.email,recipient_name:recipient.name,request_key:requestKey,payload_hash:hash,payload:closingPacketMetadata(payload,path),status:'pending',created_by:auth.data.user.id});
  if(log.error&&log.error.code!=='23505')deliveryDbError('record',log.error);
 }
 try{const result=await brokerageClosingMail(token,{action:'send',deal_id:d.id,key:requestKey});const logged=await db.from('closing_deliveries').update({status:'accepted',provider_id:result.id,error:null}).eq('request_key',requestKey);if(logged.error)throw new Error('Mail accepted but history update failed; check Sent before retrying');return reply({status:'accepted',id:result.id,archive_warning:await archiveAccepted()});}catch(e){const message=e instanceof Error?e.message:'Mail outcome unconfirmed';await db.from('closing_deliveries').update({error:message.slice(0,400)}).eq('request_key',requestKey).neq('status','accepted');return reply({error:message},502);}
 }catch(e){const code=(e as {code?:unknown})?.code;const safeCode=typeof code==='string'&&/^[A-Z0-9]{5,12}$/.test(code)?code:null;console.error('Closing packet failed',e instanceof Error?e.message:safeCode||'Unknown failure');return reply({error:e instanceof Error?e.message:safeCode?`Unable to prepare closing packet (${safeCode})`:'Unable to prepare closing packet'},400)}
});


