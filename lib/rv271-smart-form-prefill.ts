import {PDFDocument,PDFTextField} from 'pdf-lib';
export type SmartFormDeal={kind:string;address:string;seller_name:string;buyer_name:string;client_name:string;pid?:string;legal_description?:string;mls_number?:string;price?:number|null;sale_price?:number|null;listing_date?:string|null;contract_date?:string|null;subject_date?:string|null;completion_date?:string|null;possession_date?:string|null;adjustment_date?:string|null;deposit_amount?:number|null;deposit_due_date?:string|null;cooperating_brokerage?:string;cooperating_agent?:string;cooperating_email?:string};
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={
 'Seller name':['txtseller1','seller','sellername','sellerfullname','seller1name','nameofseller','vendorname'],
 'Buyer name':['buyer','buyername','buyerfullname','buyer1name','nameofbuyer','purchasername','txtbuyer1'],
 'Property address':['propertyaddress','address of property','subjectpropertyaddress','civicaddress','txtpropertyaddress','txtpropaddr','txtpropertyaddr'],
 'Realtor name':['txtl_brkagent','realtorname','realtor','agentname','listingagentname','listingrealtorname','designatedagentname','salespersonname','licenseename'],
 'Brokerage name':['txtl_broker','brokeragename','brokerage','listingbrokeragename','nameofbrokerage'],
 'Brokerage address':['brokerageaddress','listingbrokerageaddress','officeaddress','txtl_brokeraddress'],
 'Brokerage email':['brokerageemail','officeemail'],
 'Brokerage phone':['brokeragephone','officephone'],
 'MLS number':['mlsnumber','mlsno','mls#','txtmlsnumber'],
 'PID':['pid','parcelidentifier','propertyidentifier','txtpid'],
 'Legal description':['legaldescription','legaldesc','txtlegaldescription','txtlegaldesc'],
 'Listing price':['listingprice','listprice','askingprice','txtlistingprice','txtlistprice'],
 'Sale price':['saleprice','purchaseprice','contractprice','txtpurchaseprice'],
 'Listing date':['listingdate','txtlistingdate'],
 'Contract date':['contractdate','agreementdate'],
 'Subject date':['subjectremovaldate','subjectdate'],
 'Completion date':['completiondate','closingdate'],
 'Possession date':['possessiondate'],
 'Adjustment date':['adjustmentdate'],
 'Deposit amount':['depositamount'],
 'Deposit due date':['depositduedate'],
 'Cooperating brokerage':['cooperatingbrokerage','sellingbrokerage'],
 'Cooperating agent':['cooperatingagent','sellingagent'],
 'Cooperating email':['cooperatingagentemail','sellingagentemail']
} as const;
type Source=keyof typeof aliases;
export const smartFormSources=Object.keys(aliases) as Source[];
const sourceNames=smartFormSources;
export function inferSmartFormSource(name:string,category:string):Source|undefined{
 const key=normalize(name);
 return sourceNames.find(source=>!(category==='Listing'&&source==='Buyer name'||category==='Sale'&&source==='Seller name')&&(aliases[source] as readonly string[]).some(a=>normalize(a)===key));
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
  const mapped=fieldMap?.[field.getName()];const source=sourceNames.includes(mapped as Source)?mapped as Source:mapped===''?undefined:inferSmartFormSource(field.getName(),category);
  const value=source?values[source]:'';const max=field.getMaxLength();
  if(!value?.trim()||(max!==undefined&&value.length>max))continue;
  try{field.setText(value);filled++;}catch{/* leave unsupported field for manual review */}
 }
 try{return {bytes:filled?await doc.save():bytes,filled,protected:false};}catch{return {bytes,filled:0,protected:false};}
}

