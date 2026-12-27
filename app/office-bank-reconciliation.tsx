'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import {cad,cents} from '../lib/agent-reports';
import {loadSignPDFLibrary} from './sign-pdf';
import {suggestBankMatches,statementMonths} from '../lib/reconciliation-suggestions.mjs';
import styles from './BankingUpgrade.module.css';
import {textPDF} from '../supabase/functions/_shared/pdf.mjs';
import {parseBankStatement} from '../lib/bank-statement-parser.mjs';

type Row=Record<string,any>;
type PDFLine={source_index:number;date:string;description:string;amount:number;reference:string;include:boolean};
type ApprovalContext={actor_id:string;sole_admin:boolean};
type ApprovalDraft={id:string;initials:string;capacity:string;attested:boolean;reason:string};
const blankApproval=(id=''):ApprovalDraft=>({id,initials:'',capacity:'',attested:false,reason:''});
type PDFPreview={rows:PDFLine[];uncertain:string[];opening:number|null;closing:number|null;file:File|null;hash:string;id?:string};
type Props={account:Row;bankRows:Row[];ledgerRows:Row[];matches:Row[];reviews:Row[];reconciliations:Row[];period:string;setPeriod:(s:string)=>void;statementBalance:number;setStatementBalance:(n:number)=>void;busy:boolean;reload:()=>Promise<void>;notify:(s:string)=>void;importCSV:(file:File|undefined)=>Promise<void>};
const amount=(n:number)=>cad(cents(n));
export default function OfficeBankReconciliation({account,bankRows,ledgerRows,matches,reviews,reconciliations,period,setPeriod,statementBalance,setStatementBalance,busy,reload,notify,importCSV}:Props){
 const db=getSupabase()!;
 const [entry,setEntry]=useState({day:period,description:'',amount:'',reference:''});
 const [notes,setNotes]=useState('');
 const [expense,setExpense]=useState({category:'',vendor:'',gst:'0',invoice:'',confirmed:false});
 const [selectedBank,setSelectedBank]=useState(''),[selectedLedger,setSelectedLedger]=useState('');
 const expenseBank=bankRows.find(b=>b.id===selectedBank);
 const [totals,setTotals]=useState<Row|null>(null);
 const [error,setError]=useState('');
 const [working,setWorking]=useState(false);
 const [statements,setStatements]=useState<Row[]>([]);
 const [evidenceId,setEvidenceId]=useState(''),[confirmedBalance,setConfirmedBalance]=useState(''),[balanceAttested,setBalanceAttested]=useState(false);
 const periodStatements=statements.filter(s=>s.account_id===account.id&&s.period_end===period);
 const evidence=periodStatements.find(s=>s.id===evidenceId);
 const balanceConfirmed=!!evidence&&confirmedBalance.trim()!==''&&Number.isFinite(Number(confirmedBalance))&&Math.abs(Number(confirmedBalance)-statementBalance)<0.005&&balanceAttested;
 const [pdfPreview,setPdfPreview]=useState<PDFPreview|null>(null);
 const [pdfConfirmed,setPdfConfirmed]=useState(false);
 const [pdfReviewNotes,setPdfReviewNotes]=useState('');
 const [statementBusy,setStatementBusy]=useState(false);
 const [statementMessage,setStatementMessage]=useState('');
 const [reviewRows,setReviewRows]=useState<Row[]>(reviews);
 const [approvalContext,setApprovalContext]=useState<ApprovalContext|null>(null);
 const [approvalContextError,setApprovalContextError]=useState('');
 const [approvalDraft,setApprovalDraft]=useState<ApprovalDraft>(blankApproval());
 const matchedBank=new Set(matches.map(m=>m.bank_line_id));
 const matchedLedger=new Set(matches.map(m=>m.ledger_id));
 const bankCandidates=bankRows.filter(b=>b.entry_date<=period&&!matchedBank.has(b.id));
 const ledgerCandidates=ledgerRows.filter(l=>l.entry_date<=period&&!matchedLedger.has(l.id));
 const suggestions=suggestBankMatches(bankCandidates,ledgerCandidates);
 const [chosenMatches,setChosenMatches]=useState<string[]>([]);
 const [step,setStep]=useState(1);
 useEffect(()=>{setChosenMatches([]);setStep(1);setApprovalDraft(blankApproval());setEvidenceId('');setConfirmedBalance('');setBalanceAttested(false)},[account.id,period]);
 useEffect(()=>{setConfirmedBalance('');setBalanceAttested(false)},[statementBalance]);
 useEffect(()=>{let active=true;setApprovalContext(null);setApprovalContextError('');db.rpc('rv231_reconciliation_approval_context',{p_account:account.id}).then(r=>{if(!active)return;if(r.error)setApprovalContextError(r.error.message);else setApprovalContext((Array.isArray(r.data)?r.data[0]:r.data)||null)});return()=>{active=false}},[db,account.id]);
 const pending=reviewRows.filter(r=>r.account_id===account.id&&r.status==='Prepared').sort((a,b)=>b.period_end.localeCompare(a.period_end));
 const history=reconciliations.filter(r=>r.account_id===account.id).sort((a,b)=>b.period_end.localeCompare(a.period_end));
 const adjusted=statementBalance+(Number(totals?.deposits_in_transit)||0)-(Number(totals?.outstanding_cheques)||0);
 const difference=adjusted-(Number(totals?.ledger_balance)||0);
 async function loadStatements(){const r=await db.from('office_bank_statements').select('*').eq('account_id',account.id).order('period_end',{ascending:false});if(r.error)throw r.error;setStatements(r.data||[])}
 useEffect(()=>{void loadStatements().catch(e=>setStatementMessage((e as Error).message))},[account.id]);
 // An original scanned PDF can be retained independently of extraction; CSV and
 // manually entered statement lines remain available for matching.
 async function saveEvidenceOnly(file:File|undefined){
  if(!file)return;setStatementBusy(true);setStatementMessage('');
  try{
   if(!period||file.size===0||file.size>12*1024*1024)throw new Error('Choose the statement ending date and a PDF of 1 byte–12 MB.');
   const bytes=await file.arrayBuffer();
   if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new Error('Select the original PDF bank statement.');
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
   if(statements.some(s=>s.account_id===account.id&&s.source_sha256===hash))throw new Error('This PDF is already retained for this account. Select it in Review and submit.');
   const id=crypto.randomUUID(),path=`${account.brokerage_id}/${account.id}/${id}.pdf`;
   const up=await db.storage.from('office-bank-statements').upload(path,file,{contentType:'application/pdf',upsert:false});if(up.error)throw up.error;
   const record=await db.from('office_bank_statements').insert({id,brokerage_id:account.brokerage_id,account_id:account.id,period_end:period,storage_path:path,filename:file.name,statement_balance:null,source_sha256:hash,status:'Needs review'});
   if(record.error)throw record.error;
   await loadStatements();setStatementMessage('Original PDF retained privately. Enter lines manually or import the CSV, then confirm the statement balance before preparing.');
  }catch(e){setStatementMessage('Could not retain statement: '+(e as Error).message)}finally{setStatementBusy(false)}
 }
 async function extractPDF(file:File|undefined){if(!file)return;setStatementMessage('');setPdfPreview(null);setPdfConfirmed(false);setPdfReviewNotes('');if(file.size>12*1024*1024){setStatementMessage('Maximum PDF size is 12 MB');return;}setStatementBusy(true);try{
  const pdfjs=await loadSignPDFLibrary();
  const loadingTask=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/api/rv-pdfjs/6.5.438/cmaps/',cMapPacked:true,standardFontDataUrl:(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/api/rv-pdfjs/6.5.438/standard_fonts/',wasmUrl:(process.env.NEXT_PUBLIC_BASE_PATH||'')+'/api/rv-pdfjs/6.5.438/wasm/'});const pdf=await loadingTask.promise;
  const pages:string[]=[];for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const content=await page.getTextContent();let line='';let previousY:number|null=null;const out:string[]=[];for(const item of content.items){if(!('str' in item))continue;const y=(item as any).transform?.[5]??null;if(previousY!==null&&y!==null&&Math.abs(y-previousY)>2){out.push(line);line=''}line+=(line?' ':'')+item.str;if((item as any).hasEOL){out.push(line);line=''}previousY=y}if(line)out.push(line);pages.push(out.join('\n'))}await loadingTask.destroy();
  const parsed=parseBankStatement(pages.join('\n'),period);
  const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  const hash=Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
  setPdfPreview({rows:parsed.transactions.map((r:any,i:number)=>({source_index:i,date:r.date,description:r.description,amount:r.amount,reference:r.reference||'',include:true})),uncertain:parsed.uncertain,opening:Number.isFinite(parsed.opening)?parsed.opening:null,closing:Number.isFinite(parsed.closing)?parsed.closing:null,file,hash});
  if(parsed.closing!==null&&Number.isFinite(parsed.closing))setStatementBalance(parsed.closing);
  if(!parsed.transactions.length)setStatementMessage('No reliable transaction rows detected. Keep the PDF as evidence and enter transactions manually or upload the bank CSV. Scanned/image PDFs are not supported automatically.');
 }catch(e){setStatementMessage('PDF extraction failed: '+(e as Error).message)}finally{setStatementBusy(false)}}
 async function savePDF(){if(!pdfPreview)return;setStatementBusy(true);setStatementMessage('');try{
  if(!pdfConfirmed)throw new Error('Confirm that you compared the extracted rows against the original bank statement.');
  const {file,rows,uncertain,opening,hash}=pdfPreview;
  const chosen=rows.filter(r=>r.include);
  if(chosen.length>2000)throw new Error('Maximum 2,000 lines per import');
  for(const row of chosen){if(!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||!row.description.trim()||!Number.isFinite(Number(row.amount))||Number(row.amount)===0||row.date>period)throw new Error(`Check date, description and signed amount for PDF row ${row.source_index+1}`)}
  const delta=opening!==null&&pdfPreview.closing!==null?Math.round((pdfPreview.closing-opening)*100)/100:null;
  const parsedTotal=Math.round(chosen.reduce((sum,r)=>sum+Number(r.amount),0)*100)/100;
  if(delta!==null&&Math.abs(delta-parsedTotal)>0.01&&!pdfReviewNotes.trim())throw new Error('Extracted bank movements do not equal closing minus opening balance. Enter an explanation or correct the rows.');
  let id=pdfPreview.id;
  if(!id){
   if(!file)throw new Error('Select PDF again to save evidence.');
   const duplicate=statements.find(s=>s.source_sha256===hash&&s.account_id===account.id);
   if(duplicate)throw new Error('This PDF is already saved for this bank account. Use Resume import instead of uploading it twice.');
   id=crypto.randomUUID();const path=`${account.brokerage_id}/${account.id}/${id}.pdf`;
   const up=await db.storage.from('office-bank-statements').upload(path,file,{contentType:'application/pdf',upsert:false});if(up.error)throw up.error;
   const record=await db.from('office_bank_statements').insert({id,brokerage_id:account.brokerage_id,account_id:account.id,period_end:period,storage_path:path,filename:file.name,statement_balance:statementBalance,opening_balance:opening,source_sha256:hash,status:'Needs review',extracted_count:chosen.length,uncertain_count:uncertain.length,extracted_preview:chosen.map(r=>({source_index:r.source_index,date:r.date,description:r.description.trim(),amount:Number(r.amount),reference:r.reference.trim()}))});
   if(record.error){throw new Error('PDF uploaded but statement record could not be saved: '+record.error.message)}
   setPdfPreview(v=>v?{...v,id}:v);await loadStatements();
  }
  const result=await db.rpc('import_office_statement_rows',{p_statement:id,p_rows:chosen.map(r=>({source_index:r.source_index,date:r.date,description:r.description.trim(),amount:Number(r.amount),reference:r.reference.trim()}))});
  if(result.error)throw result.error;
  const imported=Number(result.data)||0;
  setPdfPreview(null);setPdfConfirmed(false);setPdfReviewNotes('');
  setStatementMessage(`Statement saved privately; ${imported} new bank lines imported (${chosen.length-imported} already imported). ${uncertain.length} unparsed lines still require checking. Match entries to the ledger before reconciliation.`);
  await reload();await loadStatements();
 }catch(e){setStatementMessage('Import not completed: '+(e as Error).message+'. Saved PDFs can be resumed below.')}finally{setStatementBusy(false)}}
 function resumeStatement(statement:Row){const rows=Array.isArray(statement.extracted_preview)?statement.extracted_preview:[];
  setPdfPreview({id:statement.id,rows:rows.map((r:PDFLine)=>({...r,include:true})),uncertain:[],opening:statement.opening_balance==null?null:Number(statement.opening_balance),closing:statement.statement_balance==null?null:Number(statement.statement_balance),hash:statement.source_sha256||'',file:null});
  setPeriod(statement.period_end);setStatementBalance(Number(statement.statement_balance||0));setPdfConfirmed(false);setPdfReviewNotes('');setStatementMessage('Resumed saved PDF import: recheck every date, amount and running balance against the original PDF. Older previews may contain incorrect amounts; correct them before importing.');
 }
 async function openStatement(path:string){const r=await db.storage.from('office-bank-statements').createSignedUrl(path,60);if(r.error)throw r.error;window.open(r.data.signedUrl,'_blank','noopener,noreferrer')}
 async function refresh(){
  const [result,revs]=await Promise.all([db.rpc('office_reconciliation_totals',{p_account:account.id,p_period:period}),db.from('office_reconciliation_reviews').select('*').eq('account_id',account.id)]);
  if(result.error)throw result.error;if(revs.error)throw revs.error;
  setTotals(Array.isArray(result.data)?result.data[0]:result.data);
  setReviewRows(revs.data||[]);
 }
 useEffect(()=>{let active=true;setTotals(null);setError('');Promise.all([db.rpc('office_reconciliation_totals',{p_account:account.id,p_period:period}),db.from('office_reconciliation_reviews').select('*').eq('account_id',account.id)]).then(([result,reviewResult])=>{if(!active)return;if(result.error)setError(result.error.message);else setTotals(Array.isArray(result.data)?result.data[0]:result.data);if(reviewResult.error)setError(reviewResult.error.message);else setReviewRows(reviewResult.data||[])});return()=>{active=false}},[account.id,period,bankRows,ledgerRows,matches]);
 async function action(fn:()=>Promise<void>){setWorking(true);setError('');try{await fn();await reload();await refresh()}catch(e){setError((e as Error).message)}finally{setWorking(false)}}
 async function postManual(e:FormEvent){e.preventDefault();await action(async()=>{const r=await db.rpc('add_office_bank_line',{p_account:account.id,p_day:entry.day,p_description:entry.description,p_amount:Number(entry.amount),p_reference:entry.reference});if(r.error)throw r.error;setEntry({...entry,description:'',amount:'',reference:''});notify('Manual bank statement line recorded')})}
 async function match(){await action(async()=>{const r=await db.rpc('match_office_bank',{bank_line:selectedBank,ledger_entry:selectedLedger});if(r.error)throw r.error;setSelectedBank('');setSelectedLedger('');notify('Statement line matched to ledger entry')})}
 async function confirmSuggestions(){const selected=suggestions.filter(s=>chosenMatches.includes(s.bank.id));if(!selected.length)return;await action(async()=>{let count=0;for(const pair of selected){const r=await db.rpc('match_office_bank',{bank_line:pair.bank.id,ledger_entry:pair.ledger.id});if(r.error){await reload();await refresh();throw Error(count+' matches recorded; next match failed: '+r.error.message)}count++}setChosenMatches([]);notify(count+' verified bank matches recorded')})}
 async function prepare(e:FormEvent){e.preventDefault();if(!balanceConfirmed||!evidence){setError('Select the original statement and confirm its ending balance first.');return}await action(async()=>{const r=await db.rpc('rv248_prepare_office_reconciliation',{p_account:account.id,p_period:period,p_statement:Number(confirmedBalance),p_statement_id:evidence.id,p_confirmed:balanceAttested,p_notes:notes});if(r.error)throw r.error;await loadStatements();setBalanceAttested(false);notify('Prepared with original bank statement for managing broker approval')})}
 async function beginApproval(id:string){
  const r=await db.rpc('rv231_reconciliation_approval_context',{p_account:account.id});
  if(r.error){setApprovalContextError(r.error.message);setApprovalContext(null);return}
  const context=(Array.isArray(r.data)?r.data[0]:r.data)||null;
  setApprovalContext(context);setApprovalContextError('');setApprovalDraft(blankApproval(id));
 }
 async function approve(e:FormEvent){e.preventDefault();const draft=approvalDraft;await action(async()=>{
  const r=await db.rpc('rv231_approve_office_reconciliation',{p_review:draft.id,p_initials:draft.initials.trim(),p_capacity:draft.capacity,p_attest:draft.attested,p_solo_reason:draft.reason.trim()});
  if(r.error)throw r.error;setApprovalDraft(blankApproval());notify('Bank reconciliation approved and signed')
 })}

 async function downloadReport(){const text=[`REALVOLT BANK RECONCILIATION`,account.name,`Period: ${period}`,`Statement balance: ${amount(statementBalance)}`,`Deposits in transit: ${amount(Number(totals?.deposits_in_transit||0))}`,`Outstanding cheques: ${amount(Number(totals?.outstanding_cheques||0))}`,`Adjusted bank balance: ${amount(adjusted)}`,`Ledger balance: ${amount(Number(totals?.ledger_balance||0))}`,`Difference: ${amount(difference)}`,`Trust liability total: ${totals?.trust_liability_total==null?'Not applicable':amount(Number(totals.trust_liability_total))}`,`Unmatched statement lines: ${totals?.unmatched_bank_count??'unknown'}`,`Notes: ${notes}`,'','Generated worksheet, not an approved reconciliation. Approval must be recorded in RealVolt.'].join('\n');const link=document.createElement('a');const bytes=await textPDF(text);const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}));link.href=url;link.download=`RealVolt-reconciliation-${period}.pdf`;link.click();URL.revokeObjectURL(url)}
 const disabled=busy||working;
 return <div className="office-recon-v2" style={{display:'grid',gap:16,marginTop:16}}>
  {error&&<div className="notice" role="alert">{error}</div>}
  <section className="panel"><div className="sectionhead"><div><h2>Monthly bank reconciliation</h2><p>{account.name} · {account.kind} · CAD</p></div><button className="btn" type="button" onClick={()=>void downloadReport().catch(e=>setError(e.message))}>Download PDF worksheet</button></div>
   <div className="crm-form-grid"><div className="field"><label>Month-end / statement ending date</label><input type="date" value={period} onChange={e=>setPeriod(e.target.value)}/></div><div className="field"><label>Ending balance on bank statement (CAD)</label><input type="number" step=".01" value={statementBalance} onChange={e=>setStatementBalance(Number(e.target.value))}/></div></div>
   <div className="crm-stats" style={{marginTop:16}}>{[[amount(statementBalance),'Bank statement'],[amount(Number(totals?.deposits_in_transit||0)),'Deposits in transit'],[amount(Number(totals?.outstanding_cheques||0)),'Uncleared cheques'],[amount(adjusted),'Adjusted bank'],[amount(Number(totals?.ledger_balance||0)),'Book ledger'],[amount(difference),'Difference']].map(([n,l])=><div key={l} className="stat"><div><strong>{n}</strong><p>{l}</p></div></div>)}</div>
   {account.kind==='Trust'&&<div className="notice">Trust liabilities by transaction: <b>{amount(Number(totals?.trust_liability_total||0))}</b> · Negative file ledgers: <b>{totals?.negative_file_count??'—'}</b>. Approval requires the bank, trust control ledger and individual file liabilities to agree.</div>}
   <p className="hint">Unmatched ledger deposits and cheques remain in transit until they appear on the bank statement. Imported bank lines without a ledger match must be resolved. Do not enter the same transaction twice.</p>
  </section>
  <nav aria-label="Reconciliation steps" className="actions">{['Import statement','Match transactions','Review and submit','Broker approval & history'].map((label,i)=><button type="button" key={label} aria-pressed={step===i+1} className={'btn '+(step===i+1?'primary':'')} onClick={()=>setStep(i+1)}>{i+1}. {label}</button>)}</nav>
  {step===1&&<><section className="panel"><h2>Monthly statement checklist & PDF upload</h2><p>Upload each account’s original PDF every month. Extracted lines are editable and must be confirmed; text-only PDFs are supported (scanned PDFs require CSV or manual entry). Bank statement imports never create ledger receipts or authorize transfers.</p>
   <div className="crm-form-grid"><div className="field"><label>Statement PDF (max 12 MB, selectable text)</label><input type="file" accept="application/pdf,.pdf" disabled={statementBusy||disabled} onChange={e=>{void extractPDF(e.target.files?.[0]);e.target.value=''}}/></div></div>
   <div className="field"><label>Retain original PDF only (for scanned statements, manual entry or CSV)</label><input type="file" aria-label="Retain original statement PDF" accept="application/pdf,.pdf" disabled={statementBusy||disabled} onChange={e=>{void saveEvidenceOnly(e.target.files?.[0]);e.target.value=''}}/></div>
   {statementMessage&&<p role="status" className="notice">{statementMessage}</p>}
   {pdfPreview&&<div style={{display:'grid',gap:12}}><h3>Review extracted lines — {pdfPreview.rows.length} candidates</h3><p className="hint">Check the original PDF for omitted lines, dates, deposits and withdrawals. Running-balance rows are accepted only when their movement can be verified; ambiguous columns need manual review. Correct the preview before importing. Positive amount = deposit, negative amount = withdrawal. No transaction is entered until you confirm.</p>
    {pdfPreview.uncertain.length>0&&<div className="notice" role="alert">{pdfPreview.uncertain.length} ambiguous dated lines need manual attention. The PDF may need CSV or manual entry.<details><summary>View unreadable rows</summary>{pdfPreview.uncertain.slice(0,100).map((line,i)=><p key={i}>{line}</p>)}</details></div>}
    <div className="crm-stats"><div className="stat"><div><strong>{pdfPreview.opening==null?'Not detected':amount(pdfPreview.opening)}</strong><p>Opening balance</p></div></div><div className="stat"><div><strong>{pdfPreview.closing==null?'Not detected':amount(pdfPreview.closing)}</strong><p>Closing balance</p></div></div><div className="stat"><div><strong>{amount(pdfPreview.rows.filter(r=>r.include).reduce((t,r)=>t+Number(r.amount||0),0))}</strong><p>Selected transaction net</p></div></div></div>
    {pdfPreview.opening!==null&&pdfPreview.closing!==null&&Math.abs((pdfPreview.closing-pdfPreview.opening)-pdfPreview.rows.filter(r=>r.include).reduce((t,r)=>t+Number(r.amount||0),0))>0.01&&<div className="notice" role="alert">The extracted rows do not add up to the statement balance movement. Correct or manually enter missing lines. This PDF cannot prove the statement is complete on its own.</div>}
    <div style={{maxHeight:400,overflow:'auto',display:'grid',gap:7}}>{pdfPreview.rows.map((r,i)=><div className="panel" key={r.source_index} style={{padding:10}}><label style={{display:'flex',alignItems:'center',gap:7}}><input type="checkbox" checked={r.include} onChange={e=>setPdfPreview(v=>v?{...v,rows:v.rows.map((x,j)=>i===j?{...x,include:e.target.checked}:x)}:v)}/> Include statement line #{r.source_index+1}</label><div className="crm-form-grid"><label className="field">Date<input type="date" value={r.date} onChange={e=>setPdfPreview(v=>v?{...v,rows:v.rows.map((x,j)=>i===j?{...x,date:e.target.value}:x)}:v)}/></label><label className="field">Amount (+deposit / -withdrawal)<input type="number" step="0.01" value={r.amount} onChange={e=>setPdfPreview(v=>v?{...v,rows:v.rows.map((x,j)=>i===j?{...x,amount:Number(e.target.value)}:x)}:v)}/></label><label className="field">Description<input value={r.description} onChange={e=>setPdfPreview(v=>v?{...v,rows:v.rows.map((x,j)=>i===j?{...x,description:e.target.value}:x)}:v)}/></label><label className="field">Reference / cheque #<input value={r.reference} onChange={e=>setPdfPreview(v=>v?{...v,rows:v.rows.map((x,j)=>i===j?{...x,reference:e.target.value}:x)}:v)}/></label></div></div>)}</div>
    <div className="field"><label>Explanation if the transaction net differs from the statement balance movement</label><textarea value={pdfReviewNotes} maxLength={1000} onChange={e=>setPdfReviewNotes(e.target.value)} placeholder="Missing lines will be entered manually, debit/credit column unclear, bank CSV used for the remaining rows…"/></div>
    <label style={{display:'flex',gap:8,alignItems:'start'}}><input type="checkbox" checked={pdfConfirmed} onChange={e=>setPdfConfirmed(e.target.checked)}/> I reviewed this extraction against the original PDF and will resolve any missing or uncertain lines before reconciliation approval.</label>
    <button type="button" className="btn primary" disabled={statementBusy||disabled||!pdfConfirmed} onClick={()=>void savePDF()}>{pdfPreview.id?'Resume selected line import':'Save PDF & import reviewed lines'}</button></div>}
   <h3>Monthly statements for this account</h3>
   {statementMonths(period,account.opening_date).map(month=>{const statement=statements.find(s=>s.period_end.startsWith(month));const approved=history.find(r=>r.period_end.startsWith(month));const prepared=pending.find(r=>r.period_end.startsWith(month));return <div className="draftrow" key={month}><div><b>{month}</b><p>{approved?'Approved & locked':prepared?'Pending broker approval':statement?'Statement uploaded — reconciliation pending':'Awaiting statement'}</p></div>{statement&&<div className="actions"><button type="button" className="btn smallbtn" onClick={()=>void openStatement(statement.storage_path).catch(e=>setStatementMessage((e as Error).message))}>View PDF</button><button type="button" className="btn smallbtn" onClick={()=>resumeStatement(statement)}>Resume import</button></div>}</div>})}
  </section>
  <section className="panel"><h2>Add bank statement transaction manually</h2><p>Use for a line shown on the bank statement. For a new General expense, select the unmatched line below and categorize it. For other missing entries, use the existing accounting workflow.</p>
   <form onSubmit={postManual}><div className="crm-form-grid"><div className="field"><label>Bank posting date</label><input required type="date" value={entry.day} onChange={e=>setEntry({...entry,day:e.target.value})}/></div><div className="field"><label>Amount (deposit + / withdrawal −)</label><input required type="number" step=".01" value={entry.amount} onChange={e=>setEntry({...entry,amount:e.target.value})}/></div><div className="field"><label>Description</label><input required value={entry.description} onChange={e=>setEntry({...entry,description:e.target.value})}/></div><div className="field"><label>Bank reference / cheque number</label><input value={entry.reference} onChange={e=>setEntry({...entry,reference:e.target.value})}/></div></div><button className="btn primary" disabled={disabled}>Record statement line</button></form>
  </section>
  <section className="panel"><h2>Import bank CSV</h2><p>CSV columns: <code>date,description,amount,reference</code> (reference optional). Date YYYY-MM-DD; signed amounts. Maximum 2,000 lines per upload.</p><input type="file" aria-label="Import bank CSV" accept=".csv,text/csv" disabled={disabled} onChange={e=>{void importCSV(e.target.files?.[0]);e.target.value=''}}/></section>
  <div className="actions"><button type="button" className="btn primary" onClick={()=>setStep(2)}>Continue to matching</button></div></>}
  {step===2&&<><section className="panel"><h2>Match bank statement with books</h2><p>{bankCandidates.length} unmatched bank statement lines · {ledgerCandidates.length} unmatched book entries through {period}</p><h3>Suggested matches</h3><p className="hint">Only mutually unique same-amount candidates are suggested. Inspect both descriptions and references; no match is posted automatically.</p>{suggestions.length===0?<p>No unambiguous suggestions. Use manual matching below.</p>:<>{suggestions.map(pair=><div className={styles.match} key={pair.bank.id}><div><label><input type="checkbox" style={{width:'auto'}} checked={chosenMatches.includes(pair.bank.id)} disabled={disabled} onChange={e=>setChosenMatches(prev=>e.target.checked?[...prev,pair.bank.id]:prev.filter(id=>id!==pair.bank.id))}/> Select verified pair</label><h4>Bank statement</h4><p>{pair.bank.entry_date} · {pair.bank.description}</p><strong>{amount(Number(pair.bank.amount))}</strong><p>{pair.bank.reference||'No reference'}</p></div><div><h4>Book ledger</h4><p>{pair.ledger.entry_date} · {pair.ledger.description}</p><strong>{amount(Number(pair.ledger.amount))}</strong><p>{pair.ledger.reference||'No reference'}</p><small>{pair.reason}</small></div></div>)}<button className="btn primary" type="button" disabled={disabled||!suggestions.some(s=>chosenMatches.includes(s.bank.id))} onClick={()=>void confirmSuggestions()}>Confirm selected matches</button></>}
   <div className="crm-form-grid"><div className="field"><label>Unmatched bank transaction</label><select value={selectedBank} onChange={e=>{setSelectedBank(e.target.value);setExpense({category:'',vendor:'',gst:'0',invoice:'',confirmed:false})}}><option value="">Select bank transaction</option>{bankCandidates.map(b=><option key={b.id} value={b.id}>{b.entry_date} · {b.description} · {amount(Number(b.amount))}</option>)}</select></div><div className="field"><label>Matching book transaction</label><select value={selectedLedger} onChange={e=>setSelectedLedger(e.target.value)}><option value="">Select book transaction</option>{ledgerCandidates.map(l=><option key={l.id} value={l.id}>{l.entry_date} · {l.description} · {amount(Number(l.amount))}</option>)}</select></div></div>
   <button className="btn" disabled={disabled||!selectedBank||!selectedLedger} onClick={()=>void match()}>Match selected transactions</button><p className="hint">The database verifies matching account, brokerage and amount. Historical approved periods cannot be altered.</p>
  </section>
  {account.kind==='Operating'&&expenseBank&&bankCandidates.some(b=>b.id===expenseBank.id)&&Number(expenseBank.amount)<0&&<section className="panel"><h2>Record new expense from selected bank line</h2><p>{expenseBank.entry_date} · {expenseBank.description} · {amount(Math.abs(Number(expenseBank.amount)))}</p><p className="hint">Use only for a genuine new expense, not a transfer, loan repayment, payroll, agent payout or previously posted payment. GST is the tax actually shown on the invoice, not an automatic 5% estimate.</p><form onSubmit={e=>{e.preventDefault();void action(async()=>{const r=await db.rpc('rv109_post_expense',{p_bank_line:expenseBank.id,p_category:expense.category,p_vendor:expense.vendor,p_gst:Number(expense.gst),p_invoice_ref:expense.invoice,p_confirm:expense.confirmed});if(r.error)throw r.error;setSelectedBank('');setSelectedLedger('');setExpense({category:'',vendor:'',gst:'0',invoice:'',confirmed:false});notify('Expense posted and matched to bank statement')})}}><div className="crm-form-grid"><label>Category<input required maxLength={100} list="rv109-expense-categories" value={expense.category} onChange={e=>setExpense({...expense,category:e.target.value,confirmed:false})}/><datalist id="rv109-expense-categories">{['Rent','Utilities','Advertising','Professional fees','Board fees','Software','Insurance','Office supplies','Bank fees','Travel','Meals','Other'].map(c=><option key={c} value={c}/>)}</datalist></label><label>Vendor<input required maxLength={200} value={expense.vendor} onChange={e=>setExpense({...expense,vendor:e.target.value,confirmed:false})}/></label><label>GST included in total<input required type="number" min="0" max={Math.abs(Number(expenseBank.amount))} step="0.01" value={expense.gst} onChange={e=>setExpense({...expense,gst:e.target.value,confirmed:false})}/></label><label>Invoice / receipt reference<input maxLength={300} value={expense.invoice} onChange={e=>setExpense({...expense,invoice:e.target.value,confirmed:false})}/></label></div><label style={{display:'flex',gap:8,margin:'12px 0'}}><input type="checkbox" checked={expense.confirmed} onChange={e=>setExpense({...expense,confirmed:e.target.checked})}/> I verified this is a new expense and not already recorded in the books.</label><button className="btn primary" disabled={disabled||!expense.confirmed}>Post expense & match</button></form></section>}
  <div className="actions"><button type="button" className="btn primary" onClick={()=>setStep(3)}>Continue to review</button></div></>}
  {step===3&&<><section className="panel"><h2>Prepare for broker approval</h2><form onSubmit={prepare}>
    <div className="field"><label htmlFor="rv248-original-statement">Original bank statement — exact ending date</label><select id="rv248-original-statement" required value={evidenceId} onChange={e=>{const selected=periodStatements.find(s=>s.id===e.target.value);setEvidenceId(e.target.value);setConfirmedBalance('');setBalanceAttested(false);if(selected?.statement_balance!=null)setStatementBalance(Number(selected.statement_balance))}}><option value="">Select the retained PDF</option>{periodStatements.map(s=><option key={s.id} value={s.id}>{s.filename} · {s.period_end}</option>)}</select></div>
    {!periodStatements.length&&<p className="notice">No original PDF for this ending date. Upload it in Import statement, even if you match transactions from CSV or manual entries.</p>}
    {evidence&&<button type="button" className="btn" onClick={()=>void openStatement(evidence.storage_path).catch(e=>setError((e as Error).message))}>View original statement</button>}
    <div className="field"><label htmlFor="rv248-confirmed-balance">Re-enter the actual ending balance from the original statement (CAD)</label><input id="rv248-confirmed-balance" required type="number" step=".01" value={confirmedBalance} onChange={e=>{setConfirmedBalance(e.target.value);setBalanceAttested(false)}} placeholder="Enter amount, including 0.00 if applicable"/></div>
    <label style={{display:'flex',gap:8,alignItems:'start'}}><input type="checkbox" required checked={balanceAttested} disabled={!evidence||confirmedBalance.trim()===''||Math.abs(Number(confirmedBalance)-statementBalance)>=0.005} onChange={e=>setBalanceAttested(e.target.checked)}/> I compared the ending balance and statement period against the original PDF and checked that all statement entries are accounted for.</label>
    {confirmedBalance.trim()!==''&&Math.abs(Number(confirmedBalance)-statementBalance)>=0.005&&<p className="notice">The re-entered balance must equal the worksheet ending balance above.</p>}
<div className="field"><label>Reconciliation notes / explanation</label><textarea maxLength={2000} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Uncleared cheques, bank charges, corrections, supporting statement…"/></div><button className="btn primary" disabled={disabled||!balanceConfirmed||!totals||Math.abs(difference)>=0.005||Number(totals?.unmatched_bank_count)!==0||Number(totals?.negative_file_count)!==0||account.kind==='Trust'&&Number(totals?.trust_liability_total)!==Number(totals?.ledger_balance)}>Prepare reconciliation</button></form><p className="hint">A second administrator must review when one is available. A sole administrator may complete an explicit, initialled managing-broker or designated-reviewer attestation. Preparing does not release funds or mark cheques paid.</p></section>
  <div className="actions"><button type="button" className="btn primary" onClick={()=>setStep(4)}>View approval and history</button></div></>}
  {step===4&&<><section className="panel"><h2>Awaiting managing broker review</h2>
   {approvalContextError&&<p role="alert" className="notice">Could not load approval permissions: {approvalContextError}</p>}
   {!approvalContext&&!approvalContextError&&<p className="hint">Checking approval permissions…</p>}
   {pending.length===0?<p>No pending approvals for this account.</p>:pending.map(r=>{
    const own=approvalContext?.actor_id===r.prepared_by,blocked=own&&!approvalContext?.sole_admin;
    const editing=approvalDraft.id===r.id;
    const original=statements.find(s=>s.id===r.rv248_statement_id&&s.account_id===r.account_id&&s.period_end===r.period_end);
    return <div className="panel" key={r.id} style={{marginTop:12}}><div className="draftrow"><div><b>{r.period_end} · {amount(Number(r.adjusted_bank_balance))}</b><p>Prepared {new Date(r.prepared_at).toLocaleString('en-CA')} · {r.notes||'No notes'}</p></div>
    <button className="btn primary" disabled={disabled||!approvalContext||blocked||editing||!original} onClick={()=>void beginApproval(r.id)}>Review &amp; sign</button></div>
    {!original&&<p className="notice">Original statement evidence is missing. Prepare this reconciliation again with the retained PDF.</p>}
    {original&&<button type="button" className="btn smallbtn" onClick={()=>void openStatement(original.storage_path).catch(e=>setError((e as Error).message))}>View original statement: {original.filename}</button>}
    {blocked&&<p className="hint">A different administrator must sign this reconciliation.</p>}
    {editing&&approvalContext&&!blocked&&original&&<form onSubmit={approve} style={{display:'grid',gap:12,marginTop:12}}>
     <div className="notice">Bank statement {amount(Number(r.statement_balance))} · Adjusted balance {amount(Number(r.adjusted_bank_balance))} · Ledger {amount(Number(r.ledger_balance))}{r.trust_liability_total!=null?' · Trust liabilities '+amount(Number(r.trust_liability_total)):''}</div>
     {own&&<p className="hint">You are the sole administrator and also prepared this reconciliation. Sign only if you are the managing broker or their authorized designate. This exception is recorded in the audit history.</p>}
     <div className="crm-form-grid"><label className="field">Reviewer initials<input required maxLength={20} value={approvalDraft.initials} onChange={e=>setApprovalDraft(v=>({...v,initials:e.target.value}))}/></label>
     <label className="field">Review capacity<select required value={approvalDraft.capacity} onChange={e=>setApprovalDraft(v=>({...v,capacity:e.target.value,attested:false}))}><option value="">Select capacity</option><option>Managing broker</option><option>Managing broker designate</option></select></label></div>
     {own&&<label className="field">Reason for sole-administrator review<textarea required minLength={10} maxLength={500} value={approvalDraft.reason} onChange={e=>setApprovalDraft(v=>({...v,reason:e.target.value}))} placeholder="Document why this approval is being signed by the preparer."/></label>}
     <label style={{display:'flex',gap:8,alignItems:'start'}}><input type="checkbox" required checked={approvalDraft.attested} onChange={e=>setApprovalDraft(v=>({...v,attested:e.target.checked}))}/> I am authorized to review this reconciliation, have checked the original statement, outstanding items and applicable trust liabilities, and attest to the figures shown. My initials, identity and review time will be recorded.</label>
     <div className="actions"><button type="button" className="btn" onClick={()=>setApprovalDraft(blankApproval())}>Cancel</button><button className="btn primary" disabled={disabled||!approvalDraft.attested||!approvalDraft.capacity||!approvalDraft.initials.trim()||(own&&approvalDraft.reason.trim().length<10)}>Sign &amp; lock reconciliation</button></div>
    </form>}</div>
   })}</section>
  <section className="panel"><h2>Approved reconciliation history</h2>{history.length===0?<p>No approved statements yet.</p>:history.map(r=>{const signed=reviewRows.find(v=>v.account_id===r.account_id&&v.period_end===r.period_end&&v.status==='Approved');return <div className="draftrow" key={r.id}><div><b>{r.period_end} · Bank {amount(Number(r.statement_balance))}</b><p>Book {amount(Number(r.ledger_balance))} · Trust liabilities {r.trust_file_total==null?'N/A':amount(Number(r.trust_file_total))} · Signed {new Date(r.signed_at).toLocaleString('en-CA')}</p>{signed?.rv231_review_initials&&<p>{signed.rv231_review_initials} · {signed.rv231_review_capacity} · {signed.rv231_review_mode}{signed.rv231_review_reason?' · '+signed.rv231_review_reason:''}</p>}</div></div>})}</section></>}
 </div>
}

