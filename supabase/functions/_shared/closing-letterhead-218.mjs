import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';

// Layout the existing reviewed financial text; do not recalculate or omit any values.
export async function closingLetterheadPDF(text,brand){
 const doc=await PDFDocument.create(),regular=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
 doc.setTitle(text.split('\n')[0]);doc.setAuthor(brand.name);
 doc.setCreationDate(new Date('2000-01-01T00:00:00Z'));doc.setModificationDate(new Date('2000-01-01T00:00:00Z'));
 const ink=rgb(.09,.17,.14),muted=rgb(.31,.37,.34),lineColor=rgb(.86,.90,.87);
 const accent=rgb(...[1,3,5].map(i=>parseInt(brand.color.slice(i,i+2),16)/255));
 let image=null;
 if(brand.logo){try{const bytes=Uint8Array.from(atob(brand.logo),c=>c.charCodeAt(0));image=brand.mime==='image/png'?await doc.embedPng(bytes):await doc.embedJpg(bytes);if(!image.width||!image.height||image.width>4096||image.height>4096)throw Error();}catch{throw new Error('Brokerage logo cannot be rendered. Upload a valid PNG or JPEG in brokerage branding.');}}
 const W=612,H=792,M=42,CW=W-M*2,BOTTOM=53,LEADING=11.5,BLOCK_GAP=4;
 const title=text.split('\n')[0],start=text.indexOf('\n\nProperty: ');
 if(start<0)throw new Error('Closing document has no transaction section');
 const blocks=text.slice(start+2).trimEnd().split(/\n\s*\n/);
 let page,y;
 // Wrap without truncating long unbroken identifiers, names, or instructions.
 function wrap(value,font,size,width){
  const out=[];let current='';
  for(let word of String(value).split(/\s+/)){
   if(!word)continue;
   if(current&&font.widthOfTextAtSize(current+' '+word,size)>width){out.push(current);current='';}
   while(font.widthOfTextAtSize(word,size)>width){
    let part='';for(const ch of word){if(part&&font.widthOfTextAtSize(part+ch,size)>width)break;part+=ch;}
    if(!part)throw new Error('Letterhead text too wide');out.push(part);word=word.slice(part.length);
   }
   if(word)current+=(current?' ':'')+word;
  }
  if(current)out.push(current);return out.length?out:[''];
 }
 function drawAt(value,x,yy,size,font=regular,color=ink){page.drawText(value,{x,y:yy,size,font,color});}
 function top(){
  page=doc.addPage([W,H]);y=H-42;
  page.drawRectangle({x:M,y:H-28,width:CW,height:4,color:accent});
  let logoWidth=0;
  if(image){const scale=Math.min(108/image.width,54/image.height,1);const width=image.width*scale,height=image.height*scale;page.drawImage(image,{x:W-M-width,y:y-height,width,height});logoWidth=width+20;}
  const headerWidth=CW-logoWidth;
  for(const l of wrap(brand.name,bold,19,headerWidth)){drawAt(l,M,y-12,19,bold);y-=23;}
  for(const v of [...brand.address,[brand.email,brand.phone].filter(Boolean).join(' | ')].filter(Boolean))for(const l of wrap(v,regular,9,headerWidth)){drawAt(l,M,y-6,9,regular,muted);y-=12;}
  y=Math.min(y,H-110)-9;
  page.drawLine({start:{x:M,y},end:{x:W-M,y},thickness:.7,color:lineColor});y-=24;
  for(const l of wrap(title,bold,16,CW)){drawAt(l,M,y,16,bold);y-=20;}
  y-=3;
  if(y<BOTTOM+70)throw new Error('Brokerage letterhead contact details are too long');
 }
 function ensure(n){if(y-n<BOTTOM)top();}
 function paragraph(value,font=regular,size=10,indent=0){
  for(const l of wrap(value,font,size,CW-indent)){ensure(LEADING);drawAt(l,M+indent,y,size,font);y-=LEADING;}
 }
 function label(s){ensure(LEADING*2);drawAt(s,M,y,8.5,bold,muted);y-=12;}
 function row(raw){
  const ix=raw.indexOf(': ');if(ix<0){paragraph(raw);return;}
  const key=raw.slice(0,ix+1),value=raw.slice(ix+2);
  // Monetary figures are right-aligned when possible; preserve verbose labels.
  if(/^\$|^CA\$/.test(value)&&regular.widthOfTextAtSize(key,9.5)+bold.widthOfTextAtSize(value,10)+22<CW){
   ensure(LEADING);drawAt(key,M,y,9.5,regular);drawAt(value,W-M-bold.widthOfTextAtSize(value,10),y,10,bold);y-=LEADING;
  }else paragraph(raw);
 }
 top();
 for(const block of blocks){
  const lines=block.split('\n');
  if(block.startsWith('Property: ')){label('TRANSACTION');for(const l of lines)row(l);}
  else if(block.startsWith('To: ')){label('CONVEYANCER');for(const l of lines)paragraph(l);}
  else if(block.startsWith('Listing commission (before GST):')){label('COMMISSION');for(const l of lines)row(l);}
  else if(block.startsWith('Deposit recorded:')){label('DEPOSIT AND REMITTANCE');for(const l of lines)row(l);}
  else if(block.startsWith('Kind regards,')||block.startsWith('Regards,')){ensure(Math.min(lines.length*LEADING,57.5));for(let i=0;i<lines.length;i++)paragraph(lines[i],i===1?bold:regular);}
  else {for(const l of lines)paragraph(l);}
  y-=BLOCK_GAP;
 }
 const pages=doc.getPages();
 for(let i=0;i<pages.length;i++){const p=pages[i];p.drawLine({start:{x:M,y:39},end:{x:W-M,y:39},thickness:.7,color:lineColor});p.drawText('Prepared through RealVolt',{x:M,y:25,size:8,font:regular,color:muted});const n=`Page ${i+1} of ${pages.length}`;p.drawText(n,{x:W-M-regular.widthOfTextAtSize(n,8),y:25,size:8,font:regular,color:muted});}
 return doc.save();
}
