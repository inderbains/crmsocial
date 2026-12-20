// A suggestion only. The administrator must confirm the number on physical stock.
export function nextChequeNumber(rows,account){
 const used=rows.filter(r=>r.account_id===account&&/^[0-9]{1,12}$/.test(String(r.cheque_number)));
 if(!used.length)return '';
 const last=used.reduce((a,b)=>Number(a.cheque_number)>Number(b.cheque_number)?a:b);
 const next=Number(last.cheque_number)+1;
 return next>999999999999?'':String(next).padStart(String(last.cheque_number).length,'0');
}
