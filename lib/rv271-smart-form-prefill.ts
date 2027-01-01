import {PDFDocument,PDFTextField} from 'pdf-lib';
export type SmartFormDeal={kind:string;address:string;seller_name:string;buyer_name:string;client_name:string;pid?:string;legal_description?:string;mls_number?:string;price?:number|null;sale_price?:number|null;listing_date?:string|null;contract_date?:string|null;subject_date?:string|null;completion_date?:string|null;possession_date?:string|null;adjustment_date?:string|null;deposit_amount?:number|null;deposit_due_date?:string|null;cooperating_brokerage?:string;cooperating_agent?:string;cooperating_email?:string};
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={
 'Seller name':['txtseller1','seller','sellername','sellerfullname','seller1name','seller1','sellername1','txtsellername1','nameofseller','vendorname','ownername','ownersname'],
 'Buyer name':['buyer','buyername','buyerfullname','buyer1name','nameofbuyer','purchasername','txtbuyer1','buyer1','buyer1name','buyername1','txtbuyername1'],
 'Property address':['propertyaddress','address of property','subjectpropertyaddress','civicaddress','txtpropertyaddress','txtpropaddr','txtpropertyaddr'],
 'Realtor name':['txtl_brkagent','realtorname','realtor','agentname','listingagentname','listingrealtorname','designatedagentname','salespersonname','licenseename'],
 'Brokerage name':['txtl_broker','brokeragename','brokerage','listingbrokeragename','nameofbrokerage'],
 'Brokerage address':['brokerageaddress','listingbrokerageaddress','officeaddress','txtl_brokeraddress'],
 'Brokerage email':['brokerageemail','officeemail'],
 'Brokerage phone':['brokeragephone','officephone'],
 'MLS number':['mlsnumber','mlsno','mls#','txtmlsnumber'],
 'PID':['pid','parcelidentifier','propertyidentifier','txtpid'],
 'Legal description':['legaldescription','legaldesc','txtlegaldescription','txtlegaldesc','txtlegal'],
 'Listing price':['listingprice','listprice','askingprice','txtlistingprice','txtlistprice','txtaskingprice'],
 'Sale price':['saleprice','purchaseprice','contractprice','txtpurchaseprice','txtsaleprice','txtcontractprice'],
 'Listing date':['listingdate','txtlistingdate'],
 'Contract date':['contractdate','agreementdate','acceptancedate','contractacceptancedate','txtcontractdate','txtacceptancedate'],
 'Subject date':['subjectremovaldate','subjectdate'],
 'Completion date':['completiondate','closingdate','txtcompletiondate'],
 'Possession date':['possessiondate','txtpossessiondate'],
 'Adjustment date':['adjustmentdate'],
 'Deposit amount':['depositamount'],
 'Deposit due date':['depositduedate'],
 'Cooperating brokerage':['cooperatingbrokerage','sellingbrokerage'],
 'Cooperating agent':['cooperatingagent','sellingagent'],
 'Cooperating email':['cooperatingagentemail','sellingagentemail']
} as const;
export type SmartFormSource=keyof typeof aliases;
type Source=SmartFormSource;
export const smartFormSources=Object.keys(aliases) as Source[];
const sourceNames=smartFormSources;
export function splitSmartDateField(name:string){
 const m=/^(.*date)_(d|dd|m|mm|mmm|mmmm|mmmmm|y|yy|yyyy)$/i.exec(name);
 return m?{base:m[1],part:m[2].toLowerCase()}:null;
}
export function inferSmartFormSource(name:string,category:string):Source|undefined{
 const key=normalize(splitSmartDateField(name)?.base||name);
 if(['price','txtprice'].includes(key))return category==='Listing'?'Listing price':category==='Sale'?'Sale price':undefined;
 return sourceNames.find(source=>!(category==='Listing'&&source==='Buyer name')&&(aliases[source] as readonly string[]).some(a=>normalize(a)===key));
}
export function smartFormSourceForField(name:string,category:string,map:Record<string,unknown>|null|undefined):Source|undefined{
 const mapped=map?.[name];
 return sourceNames.includes(mapped as Source)?mapped as Source:mapped===''?undefined:inferSmartFormSource(name,category);
}
const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
export function smartMonthNumber(raw:string):number{
 const value=raw.trim().toLowerCase();if(/^\d{1,2}$/.test(value))return Number(value);
 const index=months.findIndex(m=>m.toLowerCase()===value||m.slice(0,3).toLowerCase()===value);return index+1;
}
export function isoSmartDate(year:number,month:number,day:number):string|null{
 if(!Number.isInteger(year)||!Number.isInteger(month)||!Number.isInteger(day)||year<1000||year>9999||month<1||month>12||day<1||day>31)return null;
 const dt=new Date(Date.UTC(year,month-1,day));
 return dt.getUTCFullYear()===year&&dt.getUTCMonth()===month-1&&dt.getUTCDate()===day?dt.toISOString().slice(0,10):null;
}
export function normalizeSmartDate(raw:string):string|null{
 const s=raw.trim();let m:RegExpMatchArray|null;
 if(m=s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))return isoSmartDate(+m[1],+m[2],+m[3]);
 if(m=s.match(/^(\d{1,2})\s+([a-z]+)\.?[,]?\s+(\d{4})$/i))return isoSmartDate(+m[3],smartMonthNumber(m[2]),+m[1]);
 if(m=s.match(/^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})$/i))return isoSmartDate(+m[3],smartMonthNumber(m[1]),+m[2]);
 // For all-numeric formats require an unambiguous day/month order.
 if(m=s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)){
  const a=+m[1],b=+m[2];return a>12?isoSmartDate(+m[3],b,a):b>12?isoSmartDate(+m[3],a,b):null;
 }
 return null;
}
export function smartFormFieldValue(source:Source,name:string,raw:string):string{
 const part=source.endsWith(' date')?splitSmartDateField(name)?.part:null;
 if(!part)return raw;
 const date=normalizeSmartDate(raw);if(!date)return '';
 const [year,month,day]=date.split('-'),m=Number(month),d=Number(day);
 switch(part){case 'd':return String(d);case 'dd':return day;case 'm':return String(m);case 'mm':return month;case 'mmm':return months[m-1].slice(0,3);case 'mmmm':case 'mmmmm':return months[m-1];case 'y':case 'yyyy':return year;case 'yy':return year.slice(-2);default:return raw;}
}
export function smartFormValues(deal:SmartFormDeal,agentName:string,brokerage:{name:string;address:string;email?:string;phone?:string}):Record<Source,string>{
 const value=(v:string|number|null|undefined)=>v==null?'':String(v);
 return {'Seller name':deal.seller_name||(deal.kind==='Listing'?deal.client_name:''),'Buyer name':deal.buyer_name||(deal.kind==='Sale'?deal.client_name:''),'Property address':deal.address,'Realtor name':agentName,'Brokerage name':brokerage.name,'Brokerage address':brokerage.address,'Brokerage email':value(brokerage.email),'Brokerage phone':value(brokerage.phone),'MLS number':value(deal.mls_number),'PID':value(deal.pid),'Legal description':value(deal.legal_description),'Listing price':value(deal.price),'Sale price':value(deal.sale_price),'Listing date':value(deal.listing_date),'Contract date':value(deal.contract_date),'Subject date':value(deal.subject_date),'Completion date':value(deal.completion_date),'Possession date':value(deal.possession_date),'Adjustment date':value(deal.adjustment_date),'Deposit amount':value(deal.deposit_amount),'Deposit due date':value(deal.deposit_due_date),'Cooperating brokerage':value(deal.cooperating_brokerage),'Cooperating agent':value(deal.cooperating_agent),'Cooperating email':value(deal.cooperating_email)};
}
// Only fill empty, editable, recognized fields. Do not guess or truncate a legal field,
// change a template's static text, override existing entries, or bypass PDF protection.
export async function fillSmartForm(bytes:Uint8Array,category:string,fieldMap:Record<string,unknown>|null,values:Record<Source,string>){
 let doc:PDFDocument;
 try{doc=await PDFDocument.load(bytes);}catch(e){if(/encrypt/i.test(String(e)))return {bytes,filled:0,protected:true};throw e;}
 if(doc.getForm().getFields().some(f=>f.constructor.name==='PDFSignature')||new TextDecoder('latin1').decode(bytes).includes('/ByteRange'))return {bytes,filled:0,protected:true};
 let filled=0;
 for(const field of doc.getForm().getFields()){
  if(!(field instanceof PDFTextField)||field.isReadOnly()||field.getText()?.trim())continue;
  const source=smartFormSourceForField(field.getName(),category,fieldMap);
  const value=source?smartFormFieldValue(source,field.getName(),values[source]):'';const max=field.getMaxLength();
  if(!value?.trim()||(max!==undefined&&value.length>max))continue;
  try{field.setText(value);filled++;}catch{/* leave unsupported field for manual review */}
 }
 try{return {bytes:filled?await doc.save():bytes,filled,protected:false};}catch{return {bytes,filled:0,protected:false};}
}


// Reverse synchronization is deliberately limited to explicitly linked or
// unambiguously named transaction detail fields. No guessing from body text,
// no changes to review status, trust, commissions, or uploaded records.
export type SyncDeal=SmartFormDeal&{representation?:'listing'|'selling'};
export type SyncDocument={title:string;bytes:Uint8Array;category?:string;fieldMap?:Record<string,unknown>};
export type SyncChoice={key:string;value:string;documents:string[]};
export type SyncRow={source:Source;current:string;choices:SyncChoice[];conflict:boolean};
export type DocumentReview={rows:SyncRow[];warnings:string[];matched:number};
const commonKeys:Partial<Record<Source,keyof SmartFormDeal>>={'Property address':'address','MLS number':'mls_number','PID':'pid','Legal description':'legal_description','Seller name':'seller_name'};
const listingKeys:Partial<Record<Source,keyof SmartFormDeal>>={...commonKeys,'Listing price':'price','Listing date':'listing_date'};
const saleKeys:Partial<Record<Source,keyof SmartFormDeal>>={...commonKeys,'Buyer name':'buyer_name','Sale price':'sale_price','Contract date':'contract_date','Subject date':'subject_date','Completion date':'completion_date','Possession date':'possession_date','Adjustment date':'adjustment_date','Deposit due date':'deposit_due_date'};
function syncKeys(kind:string):Partial<Record<Source,keyof SmartFormDeal>>{return kind==='Listing'?listingKeys:kind==='Sale'?saleKeys:{};}
export function cleanSmartFieldMap(map:Record<string,unknown>|null|undefined):Record<string,string>{
 return Object.fromEntries(Object.entries(map||{}).filter(([name,v])=>name.length>0&&name.length<=512&&(v===''||sourceNames.includes(v as Source))).slice(0,2000)) as Record<string,string>;
}
function normalizeSyncValue(source:Source,raw:string):{key:string;value:string}|null{
 const s=raw.trim();if(!s)return null;
 if(source.endsWith(' date')){const date=normalizeSmartDate(s);return date?{key:date,value:date}:null;}
 if(source==='Listing price'||source==='Sale price'){
  const price=s.replace(/^CAD\s*/i,'').replace(/\s*CAD$/i,'').replace(/^\$\s*/,'');
  if(!/^(?:\d{1,13}|\d{1,3}(?:,\d{3}){1,4})(?:\.\d{1,2})?$/.test(price))return null;
  const n=Number(price.replace(/,/g,''));if(!Number.isFinite(n)||n<=0||n>=1e13)return null;
  const value=n.toFixed(2);return {key:value,value};
 }
 if(source==='PID'){
  if(!/^[\d\s-]+$/.test(s))return null;
  const digits=s.replace(/[\s-]/g,'');if(!/^\d{9}$/.test(digits))return null;
  return {key:digits,value:digits.replace(/^(\d{3})(\d{3})(\d{3})$/,'$1-$2-$3')};
 }
 if(s.length>500)return null;
 return {key:s.replace(/\s+/g,' '),value:s};
}
export async function reviewDocumentDetails(docs:SyncDocument[],deal:SyncDeal):Promise<DocumentReview>{
 const allowed=syncKeys(deal.kind),current=smartFormValues(deal,'',{name:'',address:''});
 const found=new Map<Source,Map<string,SyncChoice>>(),warnings:string[]=[];
 let matched=0;
 const add=(source:Source,value:string,title:string)=>{
  matched++;const normalized=normalizeSyncValue(source,value);
  if(!normalized){warnings.push(title+': '+source+' could not be safely interpreted. Verify the value in the PDF.');return;}
  let options=found.get(source);if(!options){options=new Map();found.set(source,options);}
  const hit=options.get(normalized.key);if(hit){if(!hit.documents.includes(title))hit.documents.push(title);}
  else options.set(normalized.key,{...normalized,documents:[title]});
 };
 for(const d of docs){
  try{
   const pdf=await PDFDocument.load(d.bytes),form=pdf.getForm();
   if(form.hasXFA()){warnings.push(d.title+': unsupported PDF form. No data was extracted.');continue;}
   const groups=new Map<string,{source:Source;year:string[];month:string[];day:string[]}>();
   for(const field of form.getFields()){
    if(!(field instanceof PDFTextField))continue;
    const name=field.getName(),source=smartFormSourceForField(name,d.category||deal.kind,d.fieldMap);
    if(!source||!allowed[source])continue;
    const raw=field.getText()?.trim();if(!raw)continue;
    const split=source.endsWith(' date')?splitSmartDateField(name):null;
    if(split){
     const key=source+'|'+split.base.toLowerCase();let group=groups.get(key);
     if(!group){group={source,year:[],month:[],day:[]};groups.set(key,group);}
     const part=split.part[0]==='y'?'year':split.part[0]==='m'?'month':'day';group[part].push(raw);
    }else add(source,raw,d.title);
   }
   for(const g of groups.values()){
    const years=[...new Set(g.year)],months=[...new Set(g.month.map(smartMonthNumber))],days=[...new Set(g.day.map(v=>/^\d{1,2}$/.test(v)?Number(v):NaN))];
    const date=years.length===1&&/^\d{4}$/.test(years[0])&&months.length===1&&days.length===1?isoSmartDate(Number(years[0]),months[0],days[0]):null;
    if(date)add(g.source,date,d.title);else{matched++;warnings.push(d.title+': '+g.source+' has incomplete or ambiguous date components. Verify all date fields.');}
   }
  }catch{warnings.push(d.title+': PDF could not be read without protection bypass. No transaction details were extracted from this file.');}
 }
 const rows:SyncRow[]=[];
 for(const [source,options] of found){
  const old=current[source]||'',oldKey=normalizeSyncValue(source,old)?.key;
  const choices=[...options.values()].filter(c=>c.key!==oldKey);
  if(choices.length)rows.push({source,current:old,choices,conflict:options.size>1});
 }
 return {rows,warnings:[...new Set(warnings)],matched};
}
export function selectedDocumentPatch(review:DocumentReview,selected:Record<string,string>,deal:SyncDeal):Record<string,string|number>{
 const keys=syncKeys(deal.kind),patch:Record<string,string|number>={};
 for(const row of review.rows){
  const field=keys[row.source],choice=row.choices.find(c=>c.key===selected[row.source]);if(!field||!choice)continue;
  const checked=normalizeSyncValue(row.source,choice.value);if(!checked||checked.key!==choice.key)continue;
  patch[field]=row.source==='Listing price'||row.source==='Sale price'?Number(checked.value):checked.value;
  // Preserve the existing transaction identity convention.
  if(row.source==='Seller name'&&(deal.kind==='Listing'||deal.representation==='listing'))patch.client_name=checked.value;
  if(row.source==='Buyer name'&&deal.kind==='Sale'&&deal.representation==='selling')patch.client_name=checked.value;
 }
 return patch;
}
