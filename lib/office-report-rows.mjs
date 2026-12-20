// Reports distinguish completion, actual payment and posting dates.
export const reportInRange=(value,from,to)=>{const day=String(value||'').slice(0,10);return /^\d{4}-\d{2}-\d{2}$/.test(day)&&day>=from&&day<=to};
export function paidCommissionRows(payouts,ledger,from,to){
 const entries=new Map(ledger.map(l=>[l.id,l]));const reversed=new Set(ledger.filter(l=>l.reverses_id&&String(l.entry_date)<=to).map(l=>l.reverses_id));
 return payouts.filter(p=>p.status==='Paid'&&reportInRange(p.paid_date,from,to)&&p.ledger_id&&entries.has(p.ledger_id)&&!reversed.has(p.ledger_id));
}
export const asOfBalance=(account,ledger,to)=>String(account.opening_date||'')>to?null:Math.round((Number(account.opening_balance||0)+ledger.filter(l=>l.account_id===account.id&&String(l.entry_date)<=to).reduce((s,l)=>s+Number(l.amount),0))*100)/100;
export const spreadsheetCell=value=>{let s=String(value??'');if(/^[\s]*[=+@-]/.test(s)&&!/^[-+]?\d+(\.\d+)?$/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
