// Paid payout snapshot is the authoritative source; do not recompute payment from live draft allocations.
const cents=(n)=>Math.round(Number(n||0)*100);
export const isDealFee=c=>c?.rv220_plan_fee===true||String(c?.rv220_plan_fee)==='true'||/(deal|transaction)[ _-]*fee/i.test((c?.category||'')+' '+(c?.description||''));
export function finalizedBreakdown(p){
 const snapshot=p.snapshot||{},expected=cents(p.deductions),has=Array.isArray(snapshot.charges);
 const charges=has?snapshot.charges.filter(x=>x&&typeof x==='object'):[];
 const monthly=Array.isArray(snapshot.monthly_bills)?snapshot.monthly_bills.filter(x=>x&&typeof x==='object'):[];
 // Some older reauthorizations included the reserved monthly rows directly in charges.
 const remaining=[...charges],used=new Set();
 for(const b of monthly){
  const found=charges.findIndex((c,i)=>!used.has(i)&&c.description===b.category+' — '+b.billing_month&&cents(c.amount)===cents(b.amount)&&cents(c.gst)===cents(b.gst));
  if(found>=0)used.add(found);else remaining.push({...b,description:b.category+' — '+b.billing_month});
 }
 const lines=remaining.filter(c=>cents(c.amount)!==0||cents(c.gst)!==0).map(c=>({label:c.description||c.category||'Deduction',amount:cents(c.amount),gst:cents(c.gst),dealFee:isDealFee(c)}));
 const total=lines.reduce((s,c)=>s+c.amount+c.gst,0);
 const complete=(has||expected===0)&&total===expected;
 return {gross:cents(p.gross),commissionGST:cents(p.gst),deductions:expected,net:cents(p.net),lines,complete,
  dealFee:complete?lines.reduce((s,c)=>s+(c.dealFee?c.amount:0),0):null,
  dealFeeGST:complete?lines.reduce((s,c)=>s+(c.dealFee?c.gst:0),0):null,
  feeGST:complete?lines.reduce((s,c)=>s+c.gst,0):null,
  otherFees:complete?lines.reduce((s,c)=>s+(c.dealFee?0:c.amount),0):null,
  beforeGST:complete?lines.reduce((s,c)=>s+c.amount,0):null};
}
export function finalizedTotals(rows){
 return rows.reduce((s,r)=>({gross:s.gross+r.gross,commissionGST:s.commissionGST+r.commissionGST,deductions:s.deductions+r.deductions,net:s.net+r.net,dealFee:s.dealFee+(r.dealFee||0),dealFeeGST:s.dealFeeGST+(r.dealFeeGST||0),feeGST:s.feeGST+(r.feeGST||0),beforeGST:s.beforeGST+(r.beforeGST||0),otherFees:s.otherFees+(r.otherFees||0),unitemized:s.unitemized+(r.complete?0:1)}),
 {gross:0,commissionGST:0,deductions:0,net:0,dealFee:0,dealFeeGST:0,feeGST:0,beforeGST:0,otherFees:0,unitemized:0});
}
export function payoutFileLabel(value){return value?'SLE-'+String(value).padStart(6,'0'):'Unassigned sale';}
export function reportPeriod(today,preset){
 const [year,month]=today.split('-').map(Number);
 if(preset==='month')return [today.slice(0,7)+'-01',today];
 if(preset==='quarter')return [year+'-'+String(Math.floor((month-1)/3)*3+1).padStart(2,'0')+'-01',today];
 if(preset==='lastYear')return [String(year-1)+'-01-01',String(year-1)+'-12-31'];
 return [String(year)+'-01-01',today];
}
// Minimal standards-compliant, uncompressed XLSX. Strings are inline text, not spreadsheet formulas.
const enc=new TextEncoder();
const xml=s=>String(s??'').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const col=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
function crc32(bytes){let c=0xffffffff;for(const b of bytes){c^=b;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0}
function zip(files){
 const chunks=[],central=[];let offset=0;
 const blank=n=>new Uint8Array(n),u16=(a,o,n)=>new DataView(a.buffer).setUint16(o,n,true),u32=(a,o,n)=>new DataView(a.buffer).setUint32(o,n,true);
 for(const [path,value] of Object.entries(files)){const name=enc.encode(path),data=enc.encode(value),crc=crc32(data),local=blank(30),cd=blank(46);
  u32(local,0,0x04034b50);u16(local,4,20);u32(local,14,crc);u32(local,18,data.length);u32(local,22,data.length);u16(local,26,name.length);
  u32(cd,0,0x02014b50);u16(cd,4,20);u16(cd,6,20);u32(cd,16,crc);u32(cd,20,data.length);u32(cd,24,data.length);u16(cd,28,name.length);u32(cd,42,offset);
  chunks.push(local,name,data);central.push(cd,name);offset+=local.length+name.length+data.length;
 }
 const length=central.reduce((s,c)=>s+c.length,0),end=blank(22);u32(end,0,0x06054b50);u16(end,8,Object.keys(files).length);u16(end,10,Object.keys(files).length);u32(end,12,length);u32(end,16,offset);
 const output=blank(offset+length+end.length);let p=0;for(const chunk of [...chunks,...central,end]){output.set(chunk,p);p+=chunk.length;}return output;
}
export function commissionXlsx(rows){
 const pre='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
 const sheet=rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const cell=col(j)+(i+1);return typeof v==='number'&&Number.isFinite(v)?'<c r="'+cell+'"><v>'+v+'</v></c>':'<c r="'+cell+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>'}).join('')+'</row>').join('');
 return zip({
 '[Content_Types].xml':pre+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':pre+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':pre+'<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Paid commissions" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':pre+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':pre+'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+sheet+'</sheetData></worksheet>'
 });
}
