// Suggest only mutually unique same-amount, same-account pairs.
// Exact nonblank reference matches rank above nearby posting dates.
// Nothing is posted until the administrator confirms and the RPC validates.
const cents=n=>Math.round(Number(n)*100);
const ref=s=>String(s||'').trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const days=(a,b)=>Math.abs(Date.parse(a)-Date.parse(b))/86400000;
export function suggestBankMatches(bank,ledger){
 const edges=[];
 for(const b of bank)for(const l of ledger){
  if(!b.account_id||b.account_id!==l.account_id||!Number.isFinite(Number(b.amount))||!Number.isFinite(Number(l.amount))||cents(b.amount)!==cents(l.amount))continue;
  const delta=days(b.entry_date,l.entry_date),br=ref(b.reference),lr=ref(l.reference);
  if(!Number.isFinite(delta)||delta>14)continue;
  if(br&&lr&&br!==lr)continue;
  if(br&&br===lr)edges.push({bank:b,ledger:l,score:2,reason:'Same amount and reference'});
  else if(delta<=3)edges.push({bank:b,ledger:l,score:1,reason:'Same amount; posting dates within 3 days'});
 }
 const best=(matches)=>{const score=Math.max(...matches.map(e=>e.score));return matches.filter(e=>e.score===score)};
 return edges.filter(e=>{const left=best(edges.filter(x=>x.bank.id===e.bank.id));const right=best(edges.filter(x=>x.ledger.id===e.ledger.id));return left.length===1&&right.length===1&&left[0]===e&&right[0]===e});
}
export function statementMonths(period,openingDate,count=12){
 if(!/^\d{4}-\d{2}/.test(period||'')||!/^\d{4}-\d{2}/.test(openingDate||''))return [];
 const out=[];const d=new Date(period.slice(0,7)+'-01T12:00:00Z');
 for(let i=0;i<count;i++){const month=d.toISOString().slice(0,7);if(month<openingDate.slice(0,7))break;out.push(month);d.setUTCMonth(d.getUTCMonth()-1)}
 return out;
}
