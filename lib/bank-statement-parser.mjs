// Conservative text-PDF bank statement parser. Never auto-post unverified rows.
// Reconcile running-balance rows using integer cents; otherwise send ambiguous
// columns and invalid dates to manual review instead of guessing amounts.
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const MONEY = String.raw`(?:\(\$?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}\)|[+-]?\$?[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})`;
const moneyEnd = new RegExp(String.raw`(?:^|\s)(${MONEY})$`);
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];
export function parseMoney(s) {
 const raw=clean(s).replace(/[$]/g,'');
 const v=raw.replace(/^\((.*)\)$/,'-$1');
 if(!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{2})?$/.test(v))return NaN;
 const n=Number(v.replace(/,/g,''));
 return Number.isFinite(n)&&Math.abs(n)<=1e12?n:NaN;
}
const cents=n=>Math.round(n*100);
function iso(y,m,d){
 if(!Number.isInteger(y)||y<1900||y>9999||m<1||m>12||d<1||d>31)return null;
 const value=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
 const time=Date.parse(value+'T12:00:00Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value?value:null;
}
function parseDate(raw,periodEnd){
 const end=String(periodEnd||''),e=end.match(/^(\d{4})-(\d{2})-(\d{2})$/);
 if(!e||iso(+e[1],+e[2],+e[3])!==end)return {error:'invalid statement period'};
 let day=null,m;
 if((m=raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)))day=iso(+m[1],+m[2],+m[3]);
 else if((m=raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/))){
  const a=+m[1],b=+m[2];if(a<=12&&b<=12)return {error:'ambiguous day/month order'};
  day=iso(+m[3],a>12?b:a,a>12?a:b);
 }else if((m=raw.match(/^([A-Za-z]{3,9})\s+(\d{1,2})$/))){
  const month=MONTHS.findIndex(name=>name===m[1].toLowerCase()||name.slice(0,3)===m[1].toLowerCase())+1,d=+m[2];
  const year=+e[1]-(month>+e[2]||(month===+e[2]&&d>+e[3])?1:0);
  day=iso(year,month,d);
  // Statements are monthly: a yearless date far from the selected period is
  // not reliable. December in a January statement correctly uses prior year.
  if(day&&(Date.parse(end)-Date.parse(day))/86400000>62)return {error:'yearless date outside statement window'};
 }
 if(!day)return {error:'invalid date'};
 if(day>end)return {error:'date after statement end'};
 return {date:day};
}
function tailAmounts(body){
 let description=body, tokens=[];
 for(;;){
  const m=description.match(moneyEnd);if(!m)break;
  tokens.unshift(m[1]);description=description.slice(0,m.index).trim();
 }
 return {description,tokens};
}
const explicitSign=s=>/[+()-]/.test(s);
export function parseBankStatement(text,periodEnd){
 const lines=String(text).split(/\r?\n/).map(clean).filter(Boolean);
 const transactions=[],uncertain=[];
 let opening=null,closing=null,previous=null,hasBalanceColumn=false,hasDebitCreditColumns=false;
 const dateStart=/^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|[A-Za-z]{3,9}\s+\d{1,2})\s+(.+)$/;
 const balancePattern=(kind)=>new RegExp(String.raw`(?:${kind})\s+balance\s*[: ]*\s*(${MONEY})\s*$`,'i');
 const reject=(line,why)=>{uncertain.push(line+' ['+why+']');previous=null};
 for(const line of lines){
  const om=line.match(balancePattern('opening|beginning')),cm=line.match(balancePattern('closing|ending'));
  if(om){const v=parseMoney(om[1]);if(Number.isFinite(v)){opening=v;previous=cents(v)}continue}
  if(cm){const v=parseMoney(cm[1]);if(Number.isFinite(v))closing=v;continue}
  const hit=line.match(dateStart);
  if(!hit){
   if(/^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|[A-Za-z]{3,9}\s+\d{1,2})$/.test(line)){reject(line,'dated line has no transaction details');continue}
   if(/\b(?:date|description|transaction)\b/i.test(line)&&/\bbalance\b/i.test(line))hasBalanceColumn=true;
   if(/\b(?:debit|withdrawals?)\b/i.test(line)&&/\b(?:credit|deposits?)\b/i.test(line))hasDebitCreditColumns=true;
   continue;
  }
  const parsed=parseDate(hit[1],periodEnd);
  if(!parsed.date){reject(line,parsed.error);continue}
  const {description,tokens}=tailAmounts(hit[2]);
  const values=tokens.map(parseMoney);
  if(!description||!tokens.length||values.some(v=>!Number.isFinite(v))){reject(line,'missing or invalid signed amount');continue}
  let amount;
  if(tokens.length===1){
   if(hasBalanceColumn||(hasDebitCreditColumns&&!explicitSign(tokens[0]))){reject(line,'ambiguous amount / balance or debit / credit columns');continue}
   amount=values[0];
   if(previous!==null)previous+=cents(amount);
  }else{
   // Only accept multi-column rows if the prior balance and this row's
   // running balance establish the exact movement. Never use the balance itself.
   if(previous===null||tokens.length>3){reject(line,'multiple amount columns with no verified prior balance');continue}
   const next=cents(values.at(-1)),delta=next-previous;
   const movements=values.slice(0,-1).map(cents), nonzero=movements.map((v,i)=>({v,i})).filter(x=>x.v!==0);
   if(nonzero.length!==1||delta===0||Math.abs(nonzero[0].v)!==Math.abs(delta)||
     (explicitSign(tokens[nonzero[0].i])&&nonzero[0].v!==delta)){
    reject(line,'running balance does not identify one transaction amount');continue;
   }
   amount=delta/100;previous=next;
  }
  if(!Number.isFinite(amount)||amount===0||Math.abs(amount)>1e12){reject(line,'zero or invalid transaction amount');continue}
  transactions.push({date:parsed.date,description,amount,reference:'',source:line});
 }
 return {transactions,uncertain,opening,closing,totalLines:lines.length};
}
