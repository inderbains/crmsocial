import {PDFDocument,PDFTextField,PDFArray,PDFRawStream,decodePDFRawStream,rgb,layoutMultilineText} from 'pdf-lib';
export type SmartFormDeal={kind:string;address:string;rv277_listing_details?:unknown;seller_name:string;buyer_name:string;client_name:string;pid?:string;legal_description?:string;mls_number?:string;price?:number|null;sale_price?:number|null;listing_date?:string|null;listing_expiry_date?:string|null;contract_date?:string|null;subject_date?:string|null;completion_date?:string|null;possession_date?:string|null;adjustment_date?:string|null;deposit_amount?:number|null;deposit_due_date?:string|null;cooperating_brokerage?:string;cooperating_agent?:string;cooperating_email?:string};
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={
 'Seller name':['txtseller1','seller','sellername','sellerfullname','seller1name','seller1','sellername1','txtsellername1','nameofseller','vendorname','ownername','ownersname'],
 'Seller legal name 1':[],
 'Seller legal name 2':[],
 'Seller legal name 3':[],
 'Seller mailing address':[],
 'Seller municipality':[],
 'Seller province':[],
 'Seller postal code':[],
 'Seller phone':[],
 'Seller cell':[],
 'Buyer name':['buyer','buyername','buyerfullname','buyer1name','nameofbuyer','purchasername','txtbuyer1','buyer1','buyer1name','buyername1','txtbuyername1'],
 'Property address':['propertyaddress','address of property','subjectpropertyaddress','civicaddress','txtpropertyaddress','txtpropaddr','txtpropertyaddr'],
 'Property street address':[],
 'Property unit number':[],
 'Property house number':[],
 'Property street name':[],
 'Property street type':[],
 'Property street direction':[],
 'Property municipality':[],
 'Property postal code':[],
 'Realtor name':['txtl_brkagent','realtorname','realtor','agentname','listingagentname','listingrealtorname','designatedagentname','salespersonname','licenseename'],
 'Brokerage name':['txtl_broker','brokeragename','brokerage','listingbrokeragename','nameofbrokerage'],
 'Brokerage address':['brokerageaddress','listingbrokerageaddress','officeaddress','txtl_brokeraddress'],
 'Brokerage street address':[],
 'Brokerage municipality':[],
 'Brokerage province':[],
 'Brokerage postal code':[],
 'Brokerage email':['brokerageemail','officeemail'],
 'Brokerage phone':['brokeragephone','officephone'],
 'MLS number':['mlsnumber','mlsno','mls#','txtmlsnumber'],
 'PID':['pid','parcelidentifier','propertyidentifier','txtpid'],
 'Other PIDs':[],
 'Sale terms':[],
 'Legal description':['legaldescription','legaldesc','txtlegaldescription','txtlegaldesc','txtlegal'],
 'Listing price':['listingprice','listprice','askingprice','txtlistingprice','txtlistprice','txtaskingprice'],
 'Sale price':['saleprice','purchaseprice','contractprice','txtpurchaseprice','txtsaleprice','txtcontractprice'],
 'Listing date':['listingdate','txtlistingdate','listingeffectivedate'],
 'Listing expiry date':['listingexpirydate','listingexpirationdate','expirydate','expirationdate','txtlistingexpirydate'],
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
// BCREA BC2040, November 2026, as supplied by the brokerage owner.
// Only the verified blank nine-page layout is eligible; a filename or title is
// never enough to place fields on another contract edition. No PDF content is bundled.
const MLS_PREFIX='rv276_mls_';
const MLS_HASH='0f507c9a00fe3e6167a3811f0749708adae2b073a9471ed6ea099d003c43dba6';
const MLS_STREAM_HASH='e796b0d5856f4fd6c3dc716c1d2cdf8b05a4e5b26dbc3affc72491b34e4ed553';
type LayoutField={name:string;page:number;x:number;right:number;bottom:number;height:number;source?:Source;multiline?:boolean};
const line=(name:string,page:number,x:number,right:number,bottom:number,source?:Source,height=13):LayoutField=>({name:MLS_PREFIX+name,page,x,right,bottom,height,source});
const MLS_FIELDS:LayoutField[]=[
 line('seller_name',1,83,303,133,'Seller legal name 1'),
 line('seller_name_2',1,83,303,161.4,'Seller legal name 2'),
 line('seller_name_3',1,83,303,189.8,'Seller legal name 3'),
 line('brokerage_name',1,359,584,133,'Brokerage name'),
 line('brokerage_street',1,359,584,161.4,'Brokerage street address'),
 line('brokerage_city',1,359,465,189.8,'Brokerage municipality'),
 line('brokerage_province',1,468,528,189.8,'Brokerage province'),
 line('brokerage_postal',1,531,584,189.8,'Brokerage postal code'),
 line('brokerage_phone',1,359,466,218.2,'Brokerage phone'),
 line('brokerage_cell',1,469,584,218.2),
 line('seller_address',1,83,303,218.2,'Seller mailing address'),
 line('seller_city',1,83,188,246.6,'Seller municipality'),
 line('seller_province',1,190,251,246.6,'Seller province'),
 line('seller_postal',1,254,303,246.6,'Seller postal code'),
 line('seller_phone',1,83,188,274.9,'Seller phone'),
 line('seller_cell',1,190,303,274.9,'Seller cell'),
 line('listing_date',1,89,407,346.8,'Listing date'),
 line('listing_expiry_date',1,63,377,371.8,'Listing expiry date'),
 line('property_street',1,105,584,556.9,'Property street address',15),
 line('property_city',1,105,442,584.4,'Property municipality',15),
 line('property_postal',1,445,584,584.4,'Property postal code',15),
 line('pid',1,105,296,611.9,'PID',15),
 line('other_pids',1,299,584,611.9,'Other PIDs'),
 {...line('legal_description',1,107,583,673,'Legal description',46),multiline:true},
 line('listing_price',2,131,307,76.9,'Listing price'),
 line('sale_terms',2,310,585,76.9,'Sale terms'),
 line('commission_total_1',3,303,584,120.2),
 line('commission_total_2',3,81,582,136.7),
 line('commission_total_3',3,81,582,159.2),
 line('commission_cooperating_1',3,81,582,237.7),
 line('commission_cooperating_2',3,81,582,260.2),
 line('commission_listing_1',3,406,584,308.2),
 line('commission_listing_2',3,81,582,328.6),
 line('commission_listing_3',3,81,582,351.1),
 line('commission_no_cooperating_1',3,81,582,434.1),
 line('commission_no_cooperating_2',3,81,582,456.6),
 line('designated_agent',4,334,583,90.2,'Realtor name'),
 line('additional_designated_agent',4,63,582,113.2),
 line('brokerage_print',8,42,290,496.8,'Brokerage name'),
 line('designated_agent_print',8,333,581,496.8,'Realtor name'),
 ...Array.from({length:8},(_,i)=>line('property_address',i+2,28,462,42.8,'Property address')),
];
const MLS_STRUCTURED_STREET=[
 line('property_unit',1,105,163,556.9,'Property unit number',15),
 line('property_house',1,166,231,556.9,'Property house number',15),
 line('property_street_name',1,234,443,556.9,'Property street name',15),
 line('property_street_type',1,446,517,556.9,'Property street type',15),
 line('property_street_direction',1,520,584,556.9,'Property street direction',15),
];
const mlsSources=new Map([...MLS_FIELDS,...MLS_STRUCTURED_STREET].map(f=>[f.name,f.source]));
async function digest(data:Uint8Array):Promise<string>{
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(data).buffer)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function matchesMLSLayout(doc:PDFDocument,bytes:Uint8Array):Promise<boolean>{
 if(doc.getPageCount()!==9||doc.getPages().some(p=>{const m=p.getMediaBox(),c=p.getCropBox();return p.getRotation().angle!==0||[m,c].some(b=>b.x!==0||b.y!==0||b.width!==612||b.height!==792)}))return false;
 try{
  if(await digest(bytes)===MLS_HASH)return true;
  // Also allow a metadata-only re-save of the same page streams.
  const parts:Uint8Array[]=[];let length=0;const boundary=new TextEncoder().encode('\0PAGE\0');
  for(const page of doc.getPages()){
   const c=page.node.Contents();const streams=c instanceof PDFArray?Array.from({length:c.size()},(_,i)=>c.lookup(i)):c?[c]:[];
   const decoded:Uint8Array[]=[];
   for(const stream of streams){
    if(!(stream instanceof PDFRawStream)||stream.getContents().length>2_000_000)return false;
    const data=decodePDFRawStream(stream).decode();length+=data.length;if(length>4_000_000)return false;decoded.push(data);
   }
   // pdf-lib adds an exact balanced q\n / Q\n pair around existing contents
   // when it creates AcroForm widgets. Strip only that harmless outer pair;
   // any other page-content mutation must still fail the known layout digest.
   while(decoded.length>=2&&decoded[0].length===2&&decoded[0][0]===113&&decoded[0][1]===10&&decoded[decoded.length-1].length===2&&decoded[decoded.length-1][0]===81&&decoded[decoded.length-1][1]===10){decoded.shift();decoded.pop();length-=4;}
   parts.push(...decoded);
   parts.push(boundary);length+=boundary.length;
  }
  const all=new Uint8Array(length);let offset=0;for(const part of parts){all.set(part,offset);offset+=part.length;}
  return await digest(all)===MLS_STREAM_HASH;
 }catch{return false;}
}
// A saved address is free text. Split only explicitly delimited municipality
// and an unambiguous Canadian postal suffix; never infer a city or house number.
function addressParts(raw:string){
 const postalMatch=raw.trim().match(/(?:[,\s]+)([A-Z]\d[A-Z]\s?\d[A-Z]\d)(?:,?\s+Canada)?$/i);
 const postal=postalMatch?postalMatch[1].replace(/\s/g,'').toUpperCase().replace(/^(.{3})(.{3})$/,'$1 $2'):'';
 const base=(postalMatch?raw.trim().slice(0,postalMatch.index):raw.trim()).replace(/,?\s+Canada$/i,'').trim();
 const provinceMatch=base.match(/(?:,\s*|\s+)(BC|British Columbia)$/i);
 const province=provinceMatch?'BC':'';
 const rest=(provinceMatch?base.slice(0,provinceMatch.index):base).trim();
 const parts=rest.split(',').map(p=>p.trim()).filter(Boolean);
 const city=parts.length>1&&/^[\p{L} .'-]+$/u.test(parts[parts.length-1])?parts.pop()||'':'';
 return {street:city?parts.join(', '):rest,city,province,postal};
}
// These optional listing-only details are stored with the existing deal row.
// Keep the legacy combined seller/address columns canonical for every other module.
export const listingDetailKeys=['seller1','seller2','seller3','sellerUnit','sellerAddress','sellerCity','sellerProvince','sellerPostal','sellerPhone','sellerCell','addressMode','legacyAddress','propertyUnit','propertyHouse','propertyStreet','propertyType','propertyDirection','propertyCity','propertyPostal','otherPids','saleTerms'] as const;
export type ListingFormDetails=Record<(typeof listingDetailKeys)[number],string>;
export function emptyListingFormDetails():ListingFormDetails{
 return {...Object.fromEntries(listingDetailKeys.map(k=>[k,''])),addressMode:'structured'} as ListingFormDetails;
}
export function cleanListingFormDetails(raw:unknown):ListingFormDetails{
 const result=emptyListingFormDetails();if(raw&&typeof raw==='object'&&!Array.isArray(raw)){
  const source=raw as Record<string,unknown>;
  for(const key of listingDetailKeys)if(typeof source[key]==='string')result[key]=(source[key] as string).trim();
 }
 result.addressMode=result.addressMode==='legacy'?'legacy':'structured';return result;
}
export function listingSellerNames(d:ListingFormDetails):string{
 return [d.seller1,d.seller2,d.seller3].map(v=>v.trim()).filter(Boolean).join('; ');
}
function streetLine(unit:string,street:string):string{
 return [unit.trim(),street.trim()].filter(Boolean).join(' - ');
}
export function listingStreetAddress(d:ListingFormDetails):string{
 return streetLine(d.propertyUnit,[d.propertyHouse,d.propertyStreet,d.propertyType,d.propertyDirection].map(v=>v.trim()).filter(Boolean).join(' '));
}
export function listingPropertyAddress(d:ListingFormDetails):string{
 return d.addressMode==='legacy'?d.legacyAddress.trim():[listingStreetAddress(d),d.propertyCity.trim(),d.propertyPostal.trim()].filter(Boolean).join(', ');
}
export function expandLegacyListingAddress(details:ListingFormDetails):ListingFormDetails{
 const part=addressParts(details.legacyAddress);
 return {...details,addressMode:'structured',legacyAddress:'',propertyUnit:'',propertyHouse:'',propertyStreet:part.street,propertyType:'',propertyDirection:'',propertyCity:part.city,propertyPostal:part.postal};
}
export function listingDetailsForDeal(deal:Pick<SmartFormDeal,'kind'|'address'|'seller_name'|'client_name'|'rv277_listing_details'>):ListingFormDetails{
 const d=cleanListingFormDetails(deal.rv277_listing_details);
 if(deal.kind!=='Listing')return emptyListingFormDetails();
 const seller=deal.seller_name||deal.client_name||'';
 const matchesSeller=!!deal.rv277_listing_details&&listingSellerNames(d)===seller.trim();
 if(!matchesSeller){
  // Another workflow may have changed the combined name. Never attach an
  // outdated owner's contact details to a different identity.
  Object.assign(d,{seller1:seller,seller2:'',seller3:'',sellerUnit:'',sellerAddress:'',sellerCity:'',sellerProvince:'',sellerPostal:'',sellerPhone:'',sellerCell:''});
 }
 const address=deal.address||'';
 if(!deal.rv277_listing_details||listingPropertyAddress(d)!==address.trim()){
  Object.assign(d,{addressMode:address?'legacy':'structured',legacyAddress:address,propertyUnit:'',propertyHouse:'',propertyStreet:'',propertyType:'',propertyDirection:'',propertyCity:'',propertyPostal:'',otherPids:'',saleTerms:''});
 }
 return d;
}
// RV279: Only place signature markers on the exact verified MLS contract.
// These are placement plans, not signatures. The signer still signs personally.
export type ListingSigningSpot={id:string;page:number;x:number;y:number;w?:number;h?:number;role:string;kind:string};
export type ListingSigningRole='Seller 1'|'Seller 2'|'Seller 3'|'Realtor'|'Managing Broker';
export function requiredListingSigningRoles(deal:Pick<SmartFormDeal,'kind'|'address'|'seller_name'|'client_name'|'rv277_listing_details'>):ListingSigningRole[]{
 if(deal.kind!=='Listing')return [];
 const d=listingDetailsForDeal(deal);
 return ['Seller 1',...(d.seller2?['Seller 2' as const]:[]),...(d.seller3?['Seller 3' as const]:[]),'Realtor','Managing Broker'];
}
export async function isVerifiedMLSContract(bytes:Uint8Array):Promise<boolean>{
 try{
  const doc=await PDFDocument.load(bytes);
  return !doc.isEncrypted&&!doc.getForm().hasXFA()&&!doc.getForm().getFields().some(f=>f.constructor.name==='PDFSignature')&&!new TextDecoder('latin1').decode(bytes).includes('/ByteRange')&&await matchesMLSLayout(doc,bytes);
 }catch{return false;}
}
export async function planListingSignatureSpots(bytes:Uint8Array,existing:ListingSigningSpot[],deal:Pick<SmartFormDeal,'kind'|'address'|'seller_name'|'client_name'|'rv277_listing_details'>,category:string):Promise<ListingSigningSpot[]>{
 if(deal.kind!=='Listing'||category!=='Listing'||!await isVerifiedMLSContract(bytes))return existing;
 const roles=requiredListingSigningRoles(deal);
 // BC2040 page 8, above the signature lines and clear of the printed seals.
 const rects:Record<ListingSigningRole,[number,number,number,number]>={'Seller 1':[42,350,140,34],'Seller 2':[226,350,140,34],'Seller 3':[410,350,140,34],'Realtor':[334,429,216,34],'Managing Broker':[42,429,216,34]};
 const result=[...existing];
 for(const role of roles){
  if(result.some(x=>x.role===role&&x.kind==='Signature'))continue;
  const [x,y,w,h]=rects[role],spot:ListingSigningSpot={id:crypto.randomUUID(),page:8,x:x/612,y:y/792,w:w/612,h:h/792,role,kind:'Signature'};
  // Never cover an existing custom marker; leave that field for manual review.
  if(result.some(s=>s.page===8&&s.x<spot.x+spot.w!&&s.x+(s.w??.22)>spot.x&&s.y<spot.y+spot.h!&&s.y+(s.h??.045)>spot.y))continue;
  result.push(spot);
 }
 return result;
}
export function missingListingSignatureRoles(deal:Pick<SmartFormDeal,'kind'|'address'|'seller_name'|'client_name'|'rv277_listing_details'>,spots:ListingSigningSpot[]):ListingSigningRole[]{
 return requiredListingSigningRoles(deal).filter(role=>!spots.some(s=>s.role===role&&s.kind==='Signature'));
}
async function configureMLS(doc:PDFDocument,bytes:Uint8Array,category:string,values:Record<Source,string>):Promise<boolean>{
 const form=doc.getForm();
 if(category!=='Listing'||form.hasXFA()||form.getFields().length||!await matchesMLSLayout(doc,bytes))return false;
 const fields=new Map<string,PDFTextField>();
 const layout=values['Property street name']?MLS_FIELDS.flatMap(f=>f.name===MLS_PREFIX+'property_street'?MLS_STRUCTURED_STREET:[f]):MLS_FIELDS;
 for(const spec of layout){
  let field=fields.get(spec.name);
  if(!field){field=form.createTextField(spec.name);if(spec.multiline)field.enableMultiline();fields.set(spec.name,field);}
  field.addToPage(doc.getPage(spec.page-1),{x:spec.x,y:792-spec.bottom,width:spec.right-spec.x,height:spec.height,borderWidth:0,backgroundColor:undefined,textColor:rgb(0,0,0)});
  // Automatic size fits long values without shortening legal descriptions.
  field.setFontSize(0);
 }
 return true;
}
export function splitSmartDateField(name:string){
 const m=/^(.*date)_(d|dd|m|mm|mmm|mmmm|mmmmm|y|yy|yyyy)$/i.exec(name);
 return m?{base:m[1],part:m[2].toLowerCase()}:null;
}
export function inferSmartFormSource(name:string,category:string):Source|undefined{
 if(name.startsWith(MLS_PREFIX))return category==='Listing'?mlsSources.get(name):undefined;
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
 if(name===MLS_PREFIX+'listing_price'&&source==='Listing price'&&raw.trim()&&Number.isFinite(Number(raw)))return new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD',currencyDisplay:'narrowSymbol'}).format(Number(raw));
 const part=source.endsWith(' date')?splitSmartDateField(name)?.part:null;
 if(!part)return raw;
 const date=normalizeSmartDate(raw);if(!date)return '';
 const [year,month,day]=date.split('-'),m=Number(month),d=Number(day);
 switch(part){case 'd':return String(d);case 'dd':return day;case 'm':return String(m);case 'mm':return month;case 'mmm':return months[m-1].slice(0,3);case 'mmmm':case 'mmmmm':return months[m-1];case 'y':case 'yyyy':return year;case 'yy':return year.slice(-2);default:return raw;}
}
export function smartFormValues(deal:SmartFormDeal,agentName:string,brokerage:{name:string;address:string;email?:string;phone?:string}):Record<Source,string>{
 const value=(v:string|number|null|undefined)=>v==null?'':String(v);
 const details=listingDetailsForDeal(deal),structured=deal.kind==='Listing'&&details.addressMode==='structured';
 const property=structured?{street:listingStreetAddress(details),city:details.propertyCity,postal:details.propertyPostal}:addressParts(deal.address||''),office=addressParts(brokerage.address||'');
 return {'Seller name':deal.seller_name||(deal.kind==='Listing'?deal.client_name:''),'Seller legal name 1':details.seller1,'Seller legal name 2':details.seller2,'Seller legal name 3':details.seller3,'Seller mailing address':streetLine(details.sellerUnit,details.sellerAddress),'Seller municipality':details.sellerCity,'Seller province':details.sellerProvince,'Seller postal code':details.sellerPostal,'Seller phone':details.sellerPhone,'Seller cell':details.sellerCell,'Buyer name':deal.buyer_name||(deal.kind==='Sale'?deal.client_name:''),'Property address':deal.address,'Property street address':property.street,'Property unit number':structured?details.propertyUnit:'','Property house number':structured?details.propertyHouse:'','Property street name':structured?details.propertyStreet:'','Property street type':structured?details.propertyType:'','Property street direction':structured?details.propertyDirection:'','Property municipality':property.city,'Property postal code':property.postal,'Realtor name':agentName,'Brokerage name':brokerage.name,'Brokerage address':brokerage.address,'Brokerage street address':office.street,'Brokerage municipality':office.city,'Brokerage province':office.province,'Brokerage postal code':office.postal,'Brokerage email':value(brokerage.email),'Brokerage phone':value(brokerage.phone),'MLS number':value(deal.mls_number),'PID':value(deal.pid),'Other PIDs':details.otherPids,'Sale terms':details.saleTerms,'Legal description':value(deal.legal_description),'Listing price':value(deal.price),'Sale price':value(deal.sale_price),'Listing date':value(deal.listing_date),'Listing expiry date':value(deal.listing_expiry_date),'Contract date':value(deal.contract_date),'Subject date':value(deal.subject_date),'Completion date':value(deal.completion_date),'Possession date':value(deal.possession_date),'Adjustment date':value(deal.adjustment_date),'Deposit amount':value(deal.deposit_amount),'Deposit due date':value(deal.deposit_due_date),'Cooperating brokerage':value(deal.cooperating_brokerage),'Cooperating agent':value(deal.cooperating_agent),'Cooperating email':value(deal.cooperating_email)};
}
// Only fill empty, editable, recognized fields. Do not guess or truncate a legal field,
// change a template's static text, override existing entries, or bypass PDF protection.
export async function fillSmartForm(bytes:Uint8Array,category:string,fieldMap:Record<string,unknown>|null,values:Record<Source,string>){
 let doc:PDFDocument;
 try{doc=await PDFDocument.load(bytes);}catch(e){if(/encrypt/i.test(String(e)))return {bytes,filled:0,protected:true};throw e;}
 if(doc.isEncrypted||doc.getForm().hasXFA()||doc.getForm().getFields().some(f=>f.constructor.name==='PDFSignature')||new TextDecoder('latin1').decode(bytes).includes('/ByteRange'))return {bytes,filled:0,protected:true};
 let configured=false;
 try{configured=await configureMLS(doc,bytes,category,values);}catch{return {bytes,filled:0,protected:false};}
 let filled=0;
 for(const field of doc.getForm().getFields()){
  if(!(field instanceof PDFTextField)||field.isReadOnly()||field.getText()?.trim())continue;
  const source=smartFormSourceForField(field.getName(),category,fieldMap);
  const value=source?smartFormFieldValue(source,field.getName(),values[source]):'';const max=field.getMaxLength();
  if(!value?.trim()||(max!==undefined&&value.length>max))continue;
  try{
   const font=doc.getForm().getDefaultFont();
   // Keep short legal descriptions at ordinary document size while retaining
   // automatic shrinking for longer legal descriptions.
   if(field.getName()===MLS_PREFIX+'legal_description'){
    const rect=field.acroField.getWidgets()[0]?.getRectangle();
    if(rect){const layout=layoutMultilineText(value,{alignment:field.getAlignment(),font,bounds:{x:0,y:0,width:rect.width-4,height:rect.height-4}});field.setFontSize(Math.min(10,layout.fontSize));}
   }
   field.setText(value);field.defaultUpdateAppearances(font);filled++;
  }catch{try{field.setText('');}catch{/* leave unsupported field for manual review */}}
 }
 try{return {bytes:filled||configured?await doc.save():bytes,filled,protected:false};}catch{return {bytes,filled:0,protected:false};}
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
   const ownerFields=['seller_name','seller_name_2','seller_name_3'].map(n=>MLS_PREFIX+n);
   const ownerNames:string[]=[];let ownerWidgets=0,ownerOverride=false;
   for(const field of form.getFields()){
    if(!(field instanceof PDFTextField))continue;
    const name=field.getName(),source=smartFormSourceForField(name,d.category||deal.kind,d.fieldMap);
    const raw=field.getText()?.trim()||'';
    const ownerIndex=ownerFields.indexOf(name);
    if(deal.kind==='Listing'&&(d.category||deal.kind)==='Listing'&&ownerIndex>=0){
     if(d.fieldMap&&Object.prototype.hasOwnProperty.call(d.fieldMap,name))ownerOverride=true;
     else{ownerWidgets++;ownerNames[ownerIndex]=raw;continue;}
    }
    if(!source||!allowed[source]||!raw)continue;
    const split=source.endsWith(' date')?splitSmartDateField(name):null;
    if(split){
     const key=source+'|'+split.base.toLowerCase();let group=groups.get(key);
     if(!group){group={source,year:[],month:[],day:[]};groups.set(key,group);}
     const part=split.part[0]==='y'?'year':split.part[0]==='m'?'month':'day';group[part].push(raw);
    }else add(source,raw,d.title);
   }
   if(ownerWidgets&&!ownerOverride){const combined=ownerNames.filter(Boolean).join('; ');if(combined)add('Seller name',combined,d.title);}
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

