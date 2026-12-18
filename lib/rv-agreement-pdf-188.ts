import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';
import type {ResendAttachment} from './rv-resend-server';
type AcceptedAgreement={id:string;version:number;document_text:string;published_at:string;acceptance:{signer_name:string;signer_email:string;accepted_at:string;consent:string}};
export async function agreementAttachment(a:AcceptedAgreement):Promise<ResendAttachment>{
 if(!a?.acceptance||!a.document_text||! /^[0-9a-f-]{36}$/i.test(a.id)||!Number.isInteger(a.version))throw new Error('Accepted agreement required');
 const record=['REALVOLT · ACCEPTED BROKERAGE AGREEMENT','Agreement ID: '+a.id+' · Version '+a.version,'Issued: '+a.published_at,'',a.document_text,'','ELECTRONIC ACCEPTANCE RECORD','Signer: '+a.acceptance.signer_name,'Verified email: '+a.acceptance.signer_email,'Accepted at (ISO timestamp): '+a.acceptance.accepted_at,a.acceptance.consent].join('\n');
 const exact=Buffer.from(record,'utf8'),basename='Brokerage-agreement-v'+a.version+'-'+a.id;
 if(exact.length>64*1024)throw new Error('Agreement exceeds receipt limit');
 // Standard PDF fonts cannot encode every language. Never silently substitute or
 // omit accepted wording: use the exact UTF-8 receipt if any glyph is unsupported.
 try{
  const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
  const visual=record.replace(/\r\n?/g,'\n').replace(/\t/g,'    ');
  for(const line of visual.split('\n'))font.encodeText(line);
  const date=new Date(a.acceptance.accepted_at);
  if(!Number.isNaN(date.valueOf())){doc.setCreationDate(date);doc.setModificationDate(date);}
  doc.setTitle('Accepted brokerage agreement · '+a.id);
  const width=612,height=792,margin=48,size=11,leading=15,available=width-2*margin;let page=doc.addPage([width,height]),y=height-margin;
  const draw=(line:string)=>{if(y<margin){page=doc.addPage([width,height]);y=height-margin;}if(line)page.drawText(line,{x:margin,y,size,font,color:rgb(.1,.2,.16)});y-=leading;};
  for(const paragraph of visual.split('\n')){
   let line='';for(const char of paragraph){if(line&&font.widthOfTextAtSize(line+char,size)>available){draw(line);line='';}line+=char;}draw(line);
  }
  // Attach exact canonical UTF-8 content inside the PDF for faithful preservation.
  await doc.attach(exact,'agreement-original.txt',{mimeType:'text/plain',description:'Exact accepted agreement and acceptance receipt'});
  return {filename:basename+'.pdf',content:Buffer.from(await doc.save()).toString('base64')};
 }catch{return {filename:basename+'.txt',content:exact.toString('base64')};}
}
