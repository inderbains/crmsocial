'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {getSupabase} from '../lib/supabase';
import {cad,cents} from '../lib/agent-reports';
import {loadSignPDFLibrary} from './sign-pdf';
import {parseBankStatement} from '../lib/bank-statement-parser.mjs';

type Row=Record<string,any>;
type PDFLine={source_index:number;date:string;description:string;amount:number;reference:string;include:boolean};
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
 const [pdfPreview,setPdfPreview]=useState<PDFPreview|null>(null);
 const [pdfConfirmed,setPdfConfirmed]=useState(false);
 const [pdfReviewNotes,setPdfReviewNotes]=useState('');
 const [statementBusy,setStatementBusy]=useState(false);
 const [statementMessage,setStatementMessage]=useState('');
 const [reviewRows,setReviewRows]=useState<Row[]>(reviews);
 const matchedBank=new Set(matches.map(m=>m.bank_line_id));
 const matchedLedger=new Set(matches.map(m=>m.ledger_id));
 const bankCandidates=bankRows.filter(b=>b.entry_date<=period&&!matchedBank.has(b.id));
 const ledgerCandidates=ledgerRows.filter(l=>l.entry_date<=period&&!matchedLedger.has(l.id));
 const pending=reviewRows.filter(r=>r.account_id===account.id&&r.status==='Prepared').sort((a,b)=>b.period_end.localeCompare(a.period_end));
 const history=reconciliations.filter(r=>r.account_id===account.id).sort((a,b)=>b.period_end.localeCompare(a.period_end));
 const adjusted=statementBalance+(Number(totals?.deposits_in_transit)||0)-(Number(totals?.outstanding_cheques)||0);
 const difference=adjusted-(Number(totals?.ledger_balance)||0);
 async function loadStatements(){const r=await db.from('office_bank_statements').select('*').eq('account_id',account.id).order('period_end',{ascending:false});if(r.error)throw r.error;setStatements(r.data||[])}
 useEffect(()=>{void loadStatements().catch(e=>setStatementMessage((e as Error).message))},[account.id]);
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
  setPeriod(statement.period_end);setStatementBalance(Number(statement.statement_balance||0));setPdfConfirmed(false);setPdfReviewNotes('');setStatementMessage('Resumed saved PDF import: review the rows and confirm before importing.');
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
 async function prepare(e:FormEvent){e.preventDefault();await action(async()=>{const r=await db.rpc('prepare_office_reconciliation',{p_account:account.id,p_period:period,p_statement:statementBalance,p_notes:notes});if(r.error)throw r.error;notify('Prepared for managing broker approval')})}
 async function approve(id:string){await action(async()=>{const r=await db.rpc('approve_office_reconciliation',{p_review:id});if(r.error)throw r.error;notify('Bank reconciliation approved and signed')})}
 function downloadReport(){const text=[`REALVOLT BANK RECONCILIATION`,account.name,`Period: ${period}`,`Statement balance: ${amount(statementBalance)}`,`Deposits in transit: ${amount(Number(totals?.deposits_in_transit||0))}`,`Outstanding cheques: ${amount(Number(totals?.outstanding_cheques||0))}`,`Adjusted bank balance: ${amount(adjusted)}`,`Ledger balance: ${amount(Number(totals?.ledger_balance||0))}`,`Difference: ${amount(difference)}`,`Trust liability total: ${totals?.trust_liability_total==null?'Not applicable':amount(Number(totals.trust_liability_total))}`,`Unmatched statement lines: ${totals?.unmatched_bank_count??'unknown'}`,`Notes: ${notes}`,'','Generated worksheet, not an approved reconciliation. Approval must be recorded in RealVolt.'].join('\n');const link=document.createElement('a');const url=URL.createObjectURL(new Blob([text],{type:'text/plain'}));link.href=url;link.download=`RealVolt-reconciliation-${period}.txt`;link.click();URL.revokeObjectURL(url)}
 const disabled=busy||working;
