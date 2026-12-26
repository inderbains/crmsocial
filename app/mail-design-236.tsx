'use client';
import {useState} from 'react';
import {Check,Copy,Globe2,AlertCircle} from 'lucide-react';

export type DnsRecord={type:string;name:string;value:string;ttl?:string;priority?:number;status?:string};
export function MailStatus({status,label}:{status?:string;label?:string}){
 const s=(status||'pending').toLowerCase();const tone=['verified','ready','accepted','active','approved'].includes(s)?'ok':['failed','error','review_required','temporary_failure'].includes(s)?'error':['pending','not_started','registered','ownership_pending','creating','unknown','processing'].includes(s)?'wait':'neutral';
 return <span className={'rvms-pill rvms-'+tone}><span className="rvms-dot"/>{label||s.replaceAll('_',' ')}</span>;
}
export function CopyText({value,label}:{value:string;label:string}){
 const [result,setResult]=useState<'idle'|'copied'|'failed'>('idle');
 return <span className="rvms-copy-wrap"><button type="button" className="rvms-copy" title={'Copy '+label} aria-label={'Copy '+label} disabled={!value} onClick={async()=>{try{await navigator.clipboard.writeText(value);setResult('copied');}catch{setResult('failed');}}}>{result==='copied'?<><Check size={14}/> Copied</>:<><Copy size={14}/> Copy</>}</button>{result==='failed'&&<small role="status">Select and copy the value manually.</small>}</span>;
}
function RecordValue({value}:{value:string}){
 return value.length>70?<details className="rvms-long-value"><summary><code>{value.slice(0,38)}…</code> <span>Show full value</span></summary><textarea readOnly aria-label="Full DNS record value" value={value} rows={4}/></details>:<code className="rvms-code">{value}</code>;
}
export function DnsRecords({records}:{records:DnsRecord[]}){
 return <div className="rvms-dns-list" role="list" aria-label="DNS records">{records.map((r,i)=><article className="rvms-dns-row" role="listitem" key={r.type+'-'+r.name+'-'+i}>
 <div className="rvms-dns-host"><span className="rvms-type">{r.type}</span><div><span className="rvms-caption">Name / host</span><code className="rvms-code">{r.name}</code></div><CopyText value={r.name} label={r.name+' record name'}/></div>
 <div className="rvms-dns-value"><span className="rvms-caption">Record value</span><div className="rvms-value-line"><RecordValue value={r.value}/><CopyText value={r.value} label={r.name+' '+r.type+' record value'}/></div></div>
 <div className="rvms-dns-meta"><span className="rvms-caption">TTL {r.ttl||'Auto'}{r.priority!==undefined?' · Priority '+r.priority:''}</span><MailStatus status={r.status}/></div>
 </article>)}</div>;
}
export function DomainSummary({domain,status,records,children}:{domain:string;status:string;records:DnsRecord[];children?:React.ReactNode}){
 const done=records.filter(r=>r.status==='verified').length;
 return <div className="rvms-domain-summary"><div className="rvms-domain-mark"><Globe2 size={26}/></div><div className="rvms-domain-info"><span className="rvms-caption">Business domain</span><h3>{domain}</h3><div className="rvms-status-line"><MailStatus status={status} label={status==='verified'?'Sending verified':undefined}/>{records.length>0&&<span>{done} of {records.length} DNS records verified</span>}</div></div>{children}</div>;
}
export function DnsWarning({children}:{children:React.ReactNode}){return <div className="rvms-warning"><AlertCircle size={18}/><span>{children}</span></div>;}
