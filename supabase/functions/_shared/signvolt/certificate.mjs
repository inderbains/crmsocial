import {PDFDocument,StandardFonts,rgb} from 'pdf-lib';

const width=612,height=792,left=42,right=570,base=rgb(.08,.16,.16),muted=rgb(.29,.37,.38),green=rgb(.11,.35,.29),line=rgb(.83,.88,.86),pale=rgb(.93,.97,.95);
const disclaimer='This activity record links the completed PDF to its recorded SHA-256 digest. It is not a certificate-authority digital signature or independent identity verification.';
const timestamp=value=>{
 if(!value)return 'Not recorded';
 return String(value).replace('T',' ').replace(/(?:Z|\+00:00)$/,' UTC');
};
export function documentOpenedAt(recipient,events){
 // This is the actual first signer PDF-render report, not an invitation click.
 const signed=Date.parse(recipient.signed_at);
 if(!Number.isFinite(signed))return null;
 return events.filter(e=>e.recipient_id===recipient.id&&e.details?.source==='signer_pdf_render_report'&&Number.isFinite(Date.parse(e.created_at))&&Date.parse(e.created_at)<=signed)
  .sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||String(a.created_at).localeCompare(String(b.created_at)))[0]?.created_at||null;
}

export async function activityCertificatePDF({envelope,recipients,documentNumber,finalDigest,openedEvents=[]}){
 if(!/^SV-[0-9]{12}$/.test(documentNumber)||!recipients.length||recipients.some(r=>r.status!=='Signed'))throw new Error('A completed signing activity record is required');
 if(!/^[a-f0-9]{64}$/i.test(envelope.prepared_sha256)||!/^[a-f0-9]{64}$/i.test(finalDigest))throw new Error('Certificate requires recorded PDF digests');
 const pdf=await PDFDocument.create(),regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),mono=await pdf.embedFont(StandardFonts.Courier);
 const date=new Date(envelope.completed_at);if(!Number.isFinite(date.getTime()))throw new Error('Invalid completion time');
 pdf.setCreationDate(date);pdf.setModificationDate(date);pdf.setCreator('SignVolt by RealVolt');pdf.setProducer('SignVolt PDF workflow');pdf.setTitle('SignVolt signing activity certificate - '+documentNumber);pdf.setSubject('Signing activity certificate for '+documentNumber);
 let page,y,escaped=false,activeSigner=null;
 // Standard PDF fonts do not cover every Unicode character. Preserve unsupported
 // code points explicitly (rather than removing or silently altering evidence).
 const safe=value=>Array.from(String(value??'Not recorded').replace(/\r\n|\r/g,'\n').replace(/\t/g,' ')).map(c=>{
  if(c==='\n')return c;
  try{if(c.charCodeAt(0)<32)throw Error();regular.encodeText(c);return c}catch{escaped=true;return 'U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')}
 }).join('');
 const draw=(value,x,yy,size=9.5,font=regular,color=base)=>page.drawText(value,{x,y:yy,size,font,color});
 const rightText=(value,yy,size=9.5,font=regular,color=base)=>draw(value,right-font.widthOfTextAtSize(value,size),yy,size,font,color);
 const rule=(yy,color=line)=>page.drawLine({start:{x:left,y:yy},end:{x:right,y:yy},color,thickness:.6});
 const nextPage=()=>{
  page=pdf.addPage([width,height]);page.drawRectangle({x:0,y:height-6,width,height:6,color:green});
  draw('SignVolt',left,744,24,bold,green);draw('.',left+bold.widthOfTextAtSize('SignVolt',24)+1,744,24,bold,green);
  draw('by RealVolt',left+1,729,8.5,regular,muted);
  rightText('DOCUMENT NUMBER',756,8,bold,muted);rightText(documentNumber,738,14,bold,green);
  rule(713);y=691;
  if(pdf.getPageCount()>1){draw('Signing activity certificate (continued)',left,y,12,bold,green);y-=24;if(activeSigner){draw(activeSigner+' (continued)',left,y,10,bold,green);y-=21}}
 };
 const ensure=amount=>{if(y-amount<62)nextPage()};
 function wrap(value,font,size,maxWidth){
  const lines=[];
  for(const para of safe(value).split('\n')){
   let current='';
   for(const word of para.split(/ +/)){
    if(!word)continue;
    const possible=current?current+' '+word:word;
    if(font.widthOfTextAtSize(possible,size)<=maxWidth){current=possible;continue}
    if(current){lines.push(current);current=''}
    for(const ch of word){if(current&&font.widthOfTextAtSize(current+ch,size)>maxWidth){lines.push(current);current=''}current+=ch}
   }
   lines.push(current||'');
  }
  return lines;
 }
 const section=label=>{ensure(54);draw(label,left,y,11.5,bold,green);rule(y-7);y-=24;};
 const row=(label,value,font=regular,size=10)=>{
  const valueX=left+149,lines=wrap(value,font,size,right-valueX),height=14;
  // Normal values stay together; exceptionally long values continue on a new page.
  if(lines.length*height+5<540)ensure(lines.length*height+5);
  lines.forEach((part,i)=>{ensure(height);if(i===0)draw(label,left,y,9,bold,muted);draw(part,valueX,y,size,font);y-=height});
  y-=3;
 };
 const paragraph=(value,size=8.7,color=muted)=>{
  for(const l of wrap(value,regular,size,right-left)){ensure(12);draw(l,left,y,size,regular,color);y-=12}
  y-=4;
 };
 nextPage();
 draw('Signing activity certificate',left,y,21,bold);y-=28;
 // A modest status panel communicates actual completed state without suggesting
 // a separate identity check or PKI signing process.
 page.drawRectangle({x:left,y:y-7,width:right-left,height:29,color:pale,borderColor:line,borderWidth:.5});
 draw('COMPLETED',left+10,y+3,10,bold,green);
 const signersLabel=recipients.length+' signer'+(recipients.length===1?'':'s')+' signed';draw(signersLabel,right-10-regular.widthOfTextAtSize(signersLabel,9.5),y+3,9.5,regular,green);
 y-=30;
 section('Document details');
 row('Request',envelope.title);
 row('Envelope ID',envelope.id,mono,9);
 row('Sender',envelope.sender_email);
 row('Sent',timestamp(envelope.sent_at));
 row('Completed',timestamp(envelope.completed_at));
 y-=6;
 for(const [i,r] of recipients.entries()){
  const label='Signer '+(i+1)+' activity';
  const rows=[
   ['Signer',r.legal_name],['Email',r.email],['Invitation link accessed',timestamp(r.link_accessed_at)],
   ['Document opened',timestamp(documentOpenedAt(r,openedEvents))],
   ['Email code verified',r.verified_at?timestamp(r.verified_at):'Not performed'],
   ['Signed',timestamp(r.signed_at)],['Reported network address',r.ip_address||'Not recorded',mono,9],
   ...(r.user_agent?[['Reported browser',r.user_agent,regular,8]]:[]),
   ['Consent',r.consent_text||'Not recorded',regular,9]
  ];
  const blockHeight=24+rows.reduce((sum,[label,value,font=regular,size=10])=>sum+wrap(value,font,size,right-left-149).length*14+3,0)+8;
  // Keep an ordinary signer's entire activity together on one page. Abnormally
  // long activity may span pages, with its signer number repeated on each.
  if(blockHeight<590)ensure(blockHeight);
  section(label);activeSigner=label;
  for(const [name,value,font,size] of rows)row(name,value,font,size);
  activeSigner=null;y-=8;
 }
 section('Document integrity');
 row('Prepared source SHA-256',envelope.prepared_sha256,mono,8.5);
 row('Completed PDF SHA-256',finalDigest,mono,8.5);
 y-=6;paragraph(disclaimer);
 if(escaped)paragraph('Unsupported characters are shown by their Unicode code-point notation (U+XXXX).');
 const pages=pdf.getPages();
 pages.forEach((p,i)=>{
  p.drawLine({start:{x:left,y:46},end:{x:right,y:46},color:line,thickness:.6});
  p.drawText('SignVolt by RealVolt  |  Signing activity record',{x:left,y:31,font:regular,size:8,color:muted});
  const label='Page '+(i+1)+' of '+pages.length;p.drawText(label,{x:right-regular.widthOfTextAtSize(label,8),y:31,font:regular,size:8,color:muted});
 });
 return pdf.save();
}
