import {PDFDocument,StandardFonts,rgb,type PDFFont} from 'pdf-lib';
import type {ResendAttachment} from './rv-resend-server';
import type {WelcomeLetter} from './rv-onboarding-brand-188';
type AcceptedAgreement={id:string;version:number;document_text:string;published_at:string;acceptance:{signer_name:string;signer_email:string;accepted_at:string;consent:string}};
export async function agreementAttachment(a:AcceptedAgreement,letter?:WelcomeLetter):Promise<ResendAttachment>{
 if(!a?.acceptance||!a.document_text||! /^[0-9a-f-]{36}$/i.test(a.id)||!Number.isInteger(a.version))throw new Error('Accepted agreement required');
 const record=['REALVOLT · ACCEPTED BROKERAGE AGREEMENT','Agreement ID: '+a.id+' · Version '+a.version,'Issued: '+a.published_at,'',a.document_text,'','ELECTRONIC ACCEPTANCE RECORD','Signer: '+a.acceptance.signer_name,'Verified email: '+a.acceptance.signer_email,'Accepted at (ISO timestamp): '+a.acceptance.accepted_at,a.acceptance.consent].join('\n');
 const exact=Buffer.from(record,'utf8'),basename='Brokerage-agreement-v'+a.version+'-'+a.id;
 if(exact.length>64*1024)throw new Error('Agreement exceeds receipt limit');
 // Canonical accepted wording is never silently substituted or omitted.
 try{
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica),bold=await doc.embedFont(StandardFonts.HelveticaBold);
  const visual=record.replace(/\r\n?/g,'\n').replace(/\t/g,'    ');
  for(const line of visual.split('\n'))font.encodeText(line);
  const date=new Date(a.acceptance.accepted_at);
  if(!Number.isNaN(date.valueOf())){doc.setCreationDate(date);doc.setModificationDate(date);}
  doc.setTitle('Accepted brokerage agreement · '+a.id);
  const width=612,height=792,margin=52,available=width-2*margin,ink=rgb(.13,.18,.16),muted=rgb(.32,.38,.35);
  const brandColor=letter?.color&&/^#[0-9a-f]{6}$/i.test(letter.color)?letter.color:'#193e32';
  const accent=rgb(...([1,3,5].map(i=>parseInt(brandColor.slice(i,i+2),16)/255) as [number,number,number]));
  let page=doc.addPage([width,height]),y=height-margin;
  const newPage=()=>{page=doc.addPage([width,height]);y=height-margin;};
  // Wrap at whitespace when possible; hard-wrap very long tokens without losing characters.
  function wrapped(text:string,f:PDFFont,size:number){
   const lines:string[]=[];let line='';
   for(const token of text.match(/\S+\s*|\s+/g)||[]){
    if(line&&f.widthOfTextAtSize(line+token,size)>available){lines.push(line.trimEnd());line='';}
    for(const char of token){if(line&&f.widthOfTextAtSize(line+char,size)>available){lines.push(line.trimEnd());line='';}line+=char;}
   }
   lines.push(line.trimEnd());return lines;
  }
  const draw=(text:string,size=11,f=font,leading=16,color=ink)=>{
   for(const line of wrapped(text,f,size)){if(y<margin+22)newPage();if(line)page.drawText(line,{x:margin,y,size,font:f,color});y-=leading;}
  };
  if(letter){
   // Cover correspondence is separate from the accepted document and its acceptance record.
   const cover=[letter.name,...letter.address,letter.salutation,...letter.paragraphs,letter.closing,letter.manager,letter.title];
   for(const line of cover)font.encodeText(line);
   if(letter.logo&&['image/png','image/jpeg'].includes(letter.mime)){
    try{const bytes=Buffer.from(letter.logo,'base64'),logo=letter.mime==='image/png'?await doc.embedPng(bytes):await doc.embedJpg(bytes);const fit=logo.scale(Math.min(140/logo.width,60/logo.height,1));page.drawImage(logo,{x:margin,y:y-fit.height,width:fit.width,height:fit.height});y-=fit.height+24;}catch{/* Bad branding image must not block the accepted agreement. */}
   }
   draw(letter.name,22,bold,28);
   for(const line of letter.address)draw(line,11,font,15,muted);
   y-=9;page.drawLine({start:{x:margin,y},end:{x:width-margin,y},thickness:2,color:accent});y-=32;
   if(!Number.isNaN(date.valueOf()))draw(new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'}).format(date)+' (UTC)',10,font,15,muted);
   y-=12;draw('Welcome to our brokerage',24,bold,30);y-=13;
   draw(letter.salutation,12,font,19);y-=9;
   for(const paragraph of letter.paragraphs){draw(paragraph,12,font,18);y-=13;}
   y-=3;draw(letter.closing,12,font,18);y-=8;draw(letter.manager,13,bold,18);if(letter.title)draw(letter.title,11,font,16,muted);draw(letter.name,11,font,16);
   newPage();
  }
  for(const paragraph of visual.split('\n')){
   const heading=/^[A-Z][A-Z ·&]+$/.test(paragraph)&&paragraph.length<90;
   if(heading&&y<margin+55)newPage();
   draw(paragraph,heading?13:11,heading?bold:font,heading?20:15,heading?ink:ink);
  }
  const pages=doc.getPages();pages.forEach((p,i)=>{p.drawLine({start:{x:margin,y:39},end:{x:width-margin,y:39},thickness:.5,color:rgb(.82,.85,.83)});p.drawText((letter&&i===0?'Welcome letter':'Accepted agreement')+'  |  '+(i+1)+' / '+pages.length,{x:margin,y:24,size:9,font,color:muted});});
  // Attach exact canonical UTF-8 content inside the PDF for faithful preservation.
  await doc.attach(exact,'agreement-original.txt',{mimeType:'text/plain',description:'Exact accepted agreement and acceptance receipt'});
  return {filename:basename+'.pdf',content:Buffer.from(await doc.save()).toString('base64')};
 }catch{return {filename:basename+'.txt',content:exact.toString('base64')};}
}
