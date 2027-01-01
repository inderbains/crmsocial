import {PDFDocument,rgb} from 'pdf-lib';
export const TEMPLATE_SPOTS_KEY='__rv273_signing_spots';
export const FILL_TOOLS=['Text field','Date field','Checkbox','Long text'] as const;
export type FillTool=typeof FILL_TOOLS[number];
export type FillBox={id:string;name:string;page:number;x:number;y:number;w:number;h:number;kind:FillTool;value:string;view:number[];auto?:boolean};
export type TemplateSpot={id:string;page:number;x:number;y:number;w?:number;h?:number;role:string;kind:string};
export const isFillTool=(tool:string):tool is FillTool=>(FILL_TOOLS as readonly string[]).includes(tool);
export const fieldLabel=(kind:FillTool)=>kind==='Date field'?'Date':kind==='Long text'?'Long text':kind==='Checkbox'?'Checkbox':'Text';
export function templateSpots(map:Record<string,unknown>|null|undefined):TemplateSpot[]{
 const raw=map?.[TEMPLATE_SPOTS_KEY];if(!Array.isArray(raw))return [];
 return raw.slice(0,500).filter((s):s is TemplateSpot=>!!s&&typeof s.id==='string'&&Number.isInteger(s.page)&&s.page>0&&[s.x,s.y].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1)&&[s.w,s.h].every(v=>v===undefined||typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1)&&['Seller 1','Seller 2','Seller 3','Buyer 1','Buyer 2','Realtor','Managing Broker'].includes(s.role)&&['Signature','Initials','Date','Full name'].includes(s.kind));
}
export function newFillBox(kind:FillTool,page:number,x:number,y:number,view:number[]):FillBox{
 const w=kind==='Checkbox'?.025:kind==='Long text'?.40:kind==='Date field'?.18:.28;
 const h=kind==='Checkbox'?.025:kind==='Long text'?.09:.025;
 const id=crypto.randomUUID();
 return {id,name:'rv273_'+(kind==='Date field'?'date':kind==='Checkbox'?'check':kind==='Long text'?'long':'text')+'_'+id,page,x:Math.max(0,Math.min(1-w,x)),y:Math.max(0,Math.min(1-h,y)),w,h,kind,value:'',view};
}
export function resizeFillBox(b:FillBox,w:number,h:number):FillBox{
 return {...b,w:Math.max(.012,Math.min(1-b.x,w)),h:Math.max(.012,Math.min(1-b.y,h))};
}
async function authorizedPdf(bytes:Uint8Array){
 const pdf=await PDFDocument.load(bytes);
 if(pdf.isEncrypted||pdf.getForm().hasXFA()||pdf.getForm().getFields().some(f=>f.constructor.name==='PDFSignature')||new TextDecoder('latin1').decode(bytes).includes('/ByteRange'))throw new Error('This protected, signed or XFA PDF does not support adding fields. Use an authorized unsigned compatible PDF.');
 return pdf;
}
export async function verifyCustomizablePDF(bytes:Uint8Array){await authorizedPdf(bytes);}
export async function addFillBoxes(bytes:Uint8Array,boxes:FillBox[]):Promise<Uint8Array>{
 if(!boxes.length)return bytes;
 if(boxes.length>500)throw new Error('Use at most 500 additional fields per document.');
 const pdf=await authorizedPdf(bytes),form=pdf.getForm();
 const names=new Set(form.getFields().map(f=>f.getName()));
 for(const b of boxes){
  const page=pdf.getPages()[b.page-1];
  if(!page||page.getRotation().angle%360!==0)throw new Error('Add fields on upright pages only.');
  if(!isFillTool(b.kind)||!/^rv273_[a-z]+_[0-9a-f-]{36}$/.test(b.name)||names.has(b.name)||b.view.length!==4||![...b.view,b.x,b.y,b.w,b.h].every(Number.isFinite)||b.x<0||b.y<0||b.w<=0||b.h<=0||b.x+b.w>1.00001||b.y+b.h>1.00001)throw new Error('Invalid fillable field. Reposition it and try again.');
  const [left,bottom,right,top]=b.view;if(right<=left||top<=bottom)throw new Error('Invalid PDF page bounds.');
  const opts={x:left+b.x*(right-left),y:top-(b.y+b.h)*(top-bottom),width:b.w*(right-left),height:b.h*(top-bottom),borderWidth:0,backgroundColor:undefined,textColor:rgb(0,0,0)};
  if(b.kind==='Checkbox'){const field=form.createCheckBox(b.name);field.addToPage(page,opts);if(b.value==='Yes')field.check();}
  else {const field=form.createTextField(b.name);if(b.kind==='Long text')field.enableMultiline();field.addToPage(page,opts);if(b.value)field.setText(b.value);}
  names.add(b.name);
 }
 return pdf.save();
}

