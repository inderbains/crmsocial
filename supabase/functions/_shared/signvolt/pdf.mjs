import {PDFDocument,PDFName,PDFSignature,StandardFonts,rgb,degrees,pushGraphicsState,popGraphicsState,concatTransformationMatrix,moveTo,lineTo,appendBezierCurve,stroke,setLineWidth,setStrokingColor,setLineCap,LineCapStyle} from 'pdf-lib';
export const consentText='I agree to use electronic records and signatures. I have reviewed this document and intend my submitted signature and initials to sign the fields assigned to me.';
export async function sha256(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(n=>n.toString(16).padStart(2,'0')).join('')}
export function validateFields(fields,recipients,pageCount,verifiedInternalRoles=false){
 if(!Array.isArray(fields)||fields.length>500||!Array.isArray(recipients)||recipients.length<1||recipients.length>20)throw new Error('Use 1–20 signers and up to 500 fields');
 const ids=new Set(),emails=new Map(),dualRoles=new Set();for(const r of recipients){if(!r.id||ids.has(r.id)||!r.name?.trim()||r.name.length>150||r.email.length>254||!/^\S+@\S+\.\S+$/.test(r.email))throw new Error('Each signer needs a unique ID, name and valid email');ids.add(r.id);const email=r.email.toLowerCase(),prior=emails.get(email);if(prior&&!(verifiedInternalRoles&&!dualRoles.has(email)&&r.internal_user_id&&prior.internal_user_id===r.internal_user_id&&r.internal_role&&prior.internal_role&&r.internal_role!==prior.internal_role&&['realtor','broker'].includes(r.internal_role)&&['realtor','broker'].includes(prior.internal_role)))throw new Error('Use a different email for each signer');if(prior)dualRoles.add(email);emails.set(email,r)}
 const fieldIds=new Set();for(const f of fields){if(typeof f.required!=='boolean')throw new Error('Invalid field requirement');if(!f.id||fieldIds.has(f.id))throw new Error('Field IDs must be unique');fieldIds.add(f.id);if(!['signature','initials','date','name','email','text','checkbox','strike','note'].includes(f.kind)||!Number.isInteger(f.page)||f.page<1||f.page>pageCount)throw new Error('Invalid field or page');for(const k of ['x','y','w','h'])if(!Number.isFinite(f[k]))throw new Error('Invalid field coordinates');if(f.x<0||f.y<0||f.w<.005||f.h<.005||f.x+f.w>1.00001||f.y+f.h>1.00001)throw new Error('Keep every field inside the page');if(!['strike','note'].includes(f.kind)&&!ids.has(f.recipient_id))throw new Error('Assign every signing field to a recipient');if(f.kind==='note'&&(!f.text?.trim()||f.text.length>2000))throw new Error('Enter text for each sender note');if(f.kind==='strike'&&!['horizontal','down','up',undefined].includes(f.direction))throw new Error('Invalid line direction')}
 for(const r of recipients)if(!fields.some(f=>['signature','initials'].includes(f.kind)&&f.recipient_id===r.id&&f.required))throw new Error('Place at least one required signature or initials field for every signer');return true;
}
export async function mergeSigningPDFs(files){const result=await PDFDocument.create();const documents=[];for(const {name,bytes} of files){const pdf=await PDFDocument.load(bytes);if(pdf.getForm().getFields().some(f=>f instanceof PDFSignature&&f.acroField.dict.get(PDFName.of('V'))&&f.acroField.dict.get(PDFName.of('V')).toString()!=='null')||new TextDecoder('latin1').decode(bytes).includes('/ByteRange'))throw new Error('Upload an unsigned source PDF; existing digital signatures cannot be preserved when preparing a new signing copy');for(const field of pdf.getForm().getFields())if(field instanceof PDFSignature)pdf.getForm().removeField(field);if(pdf.getForm().getFields().length)pdf.getForm().flatten();for(const p of pdf.getPages()){const box=p.getCropBox(),rotation=((p.getRotation().angle%360)+360)%360;if(![0,90,180,270].includes(rotation))throw new Error('Unsupported PDF rotation');const embedded=await result.embedPage(p,{left:box.x,bottom:box.y,right:box.x+box.width,top:box.y+box.height});const page=result.addPage(rotation%180?[box.height,box.width]:[box.width,box.height]);const point=rotation===90?{x:0,y:box.width}:rotation===180?{x:box.width,y:box.height}:rotation===270?{x:box.height,y:0}:{x:0,y:0};page.drawPage(embedded,{...point,rotate:degrees(-rotation)})}documents.push({name,pages:pdf.getPageCount()});if(result.getPageCount()>100)throw new Error('Use up to 100 pages per request')}
 if(result.getPageCount()===0)throw new Error('Choose at least one PDF');return {bytes:await result.save(),documents};}
export function validateValues(fields,recipient,values,legalName){if(!values||typeof values!=='object'||Array.isArray(values)||!legalName?.trim()||legalName.length>150)throw new Error('Enter your legal name and complete the assigned fields');const own=fields.filter(f=>f.recipient_id===recipient);const allowed=new Set(own.map(f=>f.id));for(const key of Object.keys(values))if(!allowed.has(key))throw new Error('Only your own fields can be submitted');for(const f of own){if(['date','name','email'].includes(f.kind))continue;const v=values[f.id];if(f.required&&(v===undefined||v===null||v===''||v===false))throw new Error('Complete every required field');if(v===undefined||v===null||v==='')continue;if(f.kind==='checkbox'){if(typeof v!=='boolean')throw new Error('Invalid checkbox value')}else if(typeof v!=='string'||v.length>220000)throw new Error('Invalid field value');else if(v.startsWith('data:')){if(!['signature','initials'].includes(f.kind)||!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(v))throw new Error('Use a PNG signature image')}else if(v.length>2000)throw new Error('Text is too long')}return true}
// The open-sided frame and tiny reference remain inside the assigned field.
function markFrame(page,font,signatureFont,number,value,rect,kind){
 const {x,y,w,h}=rect,ink=rgb(.15,.37,.43),isInitial=kind==='initials';
 const radius=isInitial?1.6:2.6,lead=isInitial?.8:1.8,gap=isInitial?.9:1.4,tail=isInitial?1.2:3;
 const left=x+.6,right=x+w-.6,top=y+h-.6,labelX=left+radius+lead+gap;
 const widthAtOne=font.widthOfTextAtSize(number,1),available=right-labelX-gap-tail;
 const naturalSize=Math.min(5.5,available/widthAtOne);
 // Condense the complete reference only when necessary for the narrow initials.
 const size=isInitial?Math.max(3.5,naturalSize):naturalSize;
 const scaleX=isInitial?Math.min(1,available/(widthAtOne*size)):1;
 const row=size+3;
 if(size<3.5||scaleX<.55||h<row+12||w<12||(!String(value).startsWith('data:')&&signatureFont.widthOfTextAtSize(String(value).replace(/[\r\n\t]+/g,' '),4)>w-4))return null;
 // The reference replaces a section of the bottom border, centered vertically
 // on its stroke. The short strokes stop before the text, never through it.
 const baseline=y+1,bottom=baseline+size*.36,arm=Math.min(w-1.2,Math.max(9,w*.46));
 const end=labelX+widthAtOne*size*scaleX+gap,k=radius*.5522847498;
 page.pushOperators(pushGraphicsState(),setLineWidth(.6),setStrokingColor(ink),setLineCap(LineCapStyle.Round),
  moveTo(left+arm,top),lineTo(left+radius,top),
  appendBezierCurve(left+radius-k,top,left,top-radius+k,left,top-radius),
  lineTo(left,bottom+radius),
  appendBezierCurve(left,bottom+radius-k,left+radius-k,bottom,left+radius,bottom),
  lineTo(labelX-gap,bottom),
  moveTo(end,bottom),lineTo(end+tail,bottom),stroke(),popGraphicsState());
 if(scaleX<1){
  page.pushOperators(pushGraphicsState(),concatTransformationMatrix(scaleX,0,0,1,labelX,baseline));
  page.drawText(number,{x:0,y:0,size,font,color:ink});
  page.pushOperators(popGraphicsState());
 }else page.drawText(number,{x:labelX,y:baseline,size,font,color:ink});
 return {x:x+3,y:y+row+1,w:w-4,h:h-row-2};
}
// Only undersized fields need this extra margin; never cover the original page.
function addReferenceMargin(page,font,number){
 const w=page.getWidth(),h=page.getHeight(),text='SignVolt document: '+number;
 const size=Math.min(7,Math.max(1,(w-8)/font.widthOfTextAtSize(text,1)));
 page.setSize(w,h+18);
 page.drawText(text,{x:4,y:h+6,size,font,color:rgb(.15,.37,.43)});
}
export async function paintPDF(bytes,fields,recipients,mode='all',timestamp='2000-01-01T00:00:00Z',documentNumber){
 if(documentNumber&&(mode!=='signatures'||!/^SV-[0-9]{12}$/.test(documentNumber)))throw new Error('Invalid final SignVolt document number');
 const referenceMargins=new Set();
 const images=new Map();const pdf=await PDFDocument.load(bytes),normal=await pdf.embedFont(StandardFonts.Helvetica),signature=await pdf.embedFont(StandardFonts.TimesRomanItalic);pdf.setModificationDate(new Date(timestamp));pdf.setCreationDate(pdf.getCreationDate()||new Date(timestamp));pdf.setCreator('SignVolt by RealVolt');pdf.setProducer('SignVolt PDF workflow');if(documentNumber)pdf.setSubject('SignVolt document '+documentNumber);
 for(const f of fields){const staticField=['strike','note'].includes(f.kind);if(mode==='static'&&!staticField||mode==='signatures'&&staticField)continue;const page=pdf.getPage(f.page-1),width=page.getWidth(),height=page.getHeight();let x=f.x*width,y=(1-f.y-f.h)*height,w=f.w*width,h=f.h*height;
 if(f.kind==='strike'){const startY=f.direction==='down'?y+h:f.direction==='up'?y:y+h/2,endY=f.direction==='down'?y:f.direction==='up'?y+h:y+h/2;page.drawLine({start:{x,y:startY},end:{x:x+w,y:endY},thickness:1.3,color:rgb(0,0,0)});continue}
 let value=f.text||'',r=recipients.find(r=>r.id===f.recipient_id);if(!staticField){if(r?.status!=='Signed')continue;value=f.kind==='date'?new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(r.signed_at)):f.kind==='name'?r.legal_name:f.kind==='email'?r.email:r.values?.[f.id];if(value===undefined||value===null||value===false||value==='')continue}
 if(documentNumber&&['signature','initials'].includes(f.kind)){
  const placed=markFrame(page,normal,signature,documentNumber,value,{x,y,w,h},f.kind);
  if(placed){({x,y,w,h}=placed)}else referenceMargins.add(f.page-1);
 }
 if(f.kind==='checkbox'){page.drawLine({start:{x:x+w*.15,y:y+h*.45},end:{x:x+w*.4,y:y+h*.15},thickness:1.5});page.drawLine({start:{x:x+w*.4,y:y+h*.15},end:{x:x+w*.9,y:y+h*.85},thickness:1.5});continue}
 if(typeof value==='string'&&value.startsWith('data:image/png;base64,')){let image=images.get(value);if(!image){const header=Uint8Array.from(atob(value.split(',')[1].slice(0,44)),c=>c.charCodeAt(0));if(header.length<24)throw new Error('Invalid signature PNG');const size=new DataView(header.buffer);if(size.getUint32(16)>1200||size.getUint32(20)>400)throw new Error('Signature image dimensions are too large');image=await pdf.embedPng(value);images.set(value,image)}const scale=Math.min(w/image.width,h/image.height);page.drawImage(image,{x:x+(w-image.width*scale)/2,y:y+(h-image.height*scale)/2,width:image.width*scale,height:image.height*scale});continue}
 const text=String(value).replace(/[\r\n\t]+/g,' '),font=['signature','initials'].includes(f.kind)?signature:normal;font.encodeText(text);let size=Math.min(f.kind==='signature'?25:14,h*.72);while(size>4&&font.widthOfTextAtSize(text,size)>w)size-=.25;if(font.widthOfTextAtSize(text,size)>w)throw new Error('A field is too small for its text. Enlarge it in a new request.');page.drawText(text,{x,y:y+(h-size)/2+size*.15,size,font,color:rgb(.04,.08,.12)})
 }
 for(const i of referenceMargins)addReferenceMargin(pdf.getPage(i),normal,documentNumber);
 return pdf.save();
}

