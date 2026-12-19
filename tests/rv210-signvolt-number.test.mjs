import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument,decodePDFRawStream,StandardFonts} from 'pdf-lib';
import {paintPDF,sha256} from '../supabase/functions/_shared/signvolt/pdf.mjs';
const number='SV-000000000001', time='2026-12-19T06:00:00Z';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const field=(id,x,y,w=.22,h=.045)=>({id,kind:'signature',recipient_id:'client',page:1,x,y,w,h,required:true});
const signed=values=>[{id:'client',status:'Signed',values,signed_at:time}];
async function blank(){
 const doc=await PDFDocument.create(),page=doc.addPage([612,792]),font=await doc.embedFont(StandardFonts.Helvetica);
 page.drawText('Original agreement',{x:36,y:740,font,size:12});
 doc.setCreationDate(new Date(time));return doc.save();
}
async function contents(bytes){
 const doc=await PDFDocument.load(bytes),page=doc.getPage(0);
 const raw=page.node.Contents().asArray().map(ref=>Buffer.from(decodePDFRawStream(doc.context.lookup(ref)).decode()).toString()).join('\n');
 return {doc,page,raw};
}
const hex=Buffer.from(number).toString('hex').toUpperCase();
test('final PDF puts matching very small permanent reference in each open-sided signature half-box; retries keep bytes stable',async()=>{
 const base=await blank(),fields=[field('one',.13,.60),field('two',.60,.76)],recipients=signed({one:'Alex Client',two:'Alex Client'});
 const final=await paintPDF(base,fields,recipients,'signatures',time,number);
 const again=await paintPDF(base,fields,recipients,'signatures',time,number);
 assert.equal(await sha256(final),await sha256(again));
 const {doc,page,raw}=await contents(final);
 assert.equal(doc.getSubject(),'SignVolt document '+number);
 assert.deepEqual(page.getSize(),{width:612,height:792});
 assert.equal(raw.split(hex).length-1,2);
 assert.equal((raw.match(/0\.6 w/g)||[]).length,2);
 assert.equal((raw.match(/ c\n/g)||[]).length,4);
 assert.equal((raw.match(/1 J\n/g)||[]).length,2);
 assert.equal((raw.match(/5\.5 Tf/g)||[]).length,2);
 assert.ok(raw.includes(Buffer.from('Original agreement').toString('hex').toUpperCase()));
});
test('undersized field preserves original placement and adds reference in blank margin rather than covering contract text',async()=>{
 const output=await paintPDF(await blank(),[field('tiny',.13,.60,.025,.035)],signed({tiny:'A'}),'signatures',time,number);
 const {page,raw}=await contents(output);
 assert.deepEqual(page.getSize(),{width:612,height:810});
 assert.ok(raw.includes(hex));
 assert.ok(raw.includes(Buffer.from('Original agreement').toString('hex').toUpperCase()));
});
test('drafts and partial copies do not receive a permanent document number',async()=>{
 const base=await blank(),fields=[field('one',.13,.60)];
 const partial=await paintPDF(base,fields,signed({one:'Alex Client'}),'signatures',time);
 const {doc,raw}=await contents(partial);
 assert.ok(!raw.includes(hex));
 assert.ok(!doc.getSubject()?.includes('SignVolt document'));
 await assert.rejects(paintPDF(base,fields,signed({one:'A'}),'static',time,number),/Invalid final/);
 await assert.rejects(paintPDF(base,fields,signed({one:'A'}),'signatures',time,'incorrect'),/Invalid final/);
});
test('finalization reserves once, stamps the PDF before hashing, and writes the exact same ID on the audit certificate',()=>{
 const edge=src('supabase/functions/signvolt/index.ts');
 assert.match(edge,/if\(e.status==='Completed'\)\{await deliverCompleted\(e\);return e;\}/);
 assert.match(edge,/db.rpc\('rv210_reserve_document_number',\{p_envelope:e.id\}\)/);
 assert.match(edge,/const documentNumber=reserved.data;const output=await paintPDF\(source,e.fields,recipients,'signatures',e.completed_at,documentNumber\),digest=await sha256\(output\)/);
 assert.match(edge,/activityCertificatePDF\(\{envelope:e,recipients,documentNumber,finalDigest:digest,openedEvents:opened.data\|\|\[\]\}\)/);
 assert.match(edge,/document_number:documentNumber/);
});

test('default square initials and full signature receive the same complete ID without enlarging the page',async()=>{
 const base=await blank();
 const initial={...field('initial',.72,.6,.045,.045/(792/612)),kind:'initials'};
 const fields=[field('one',.13,.6),initial];
 const output=await paintPDF(base,fields,signed({one:'Alex Client',initial:'AC'}),'signatures',time,number);
 const {page,raw}=await contents(output);
 assert.deepEqual(page.getSize(),{width:612,height:792});
 assert.equal(raw.split(hex).length-1,2);
 assert.equal((raw.match(/0\.6 w/g)||[]).length,2);
 assert.equal((raw.match(/ c\n/g)||[]).length,4);
 assert.equal((raw.match(/1 J\n/g)||[]).length,2);
 assert.equal((raw.match(/3\.5 Tf/g)||[]).length,1);
 assert.match(raw,/0\.[0-9]+ 0 0 1 [\d.]+ [\d.]+ cm/);
});
test('default square initials also receive the frame when drawn as a PNG',async()=>{
 const initial={...field('initial',.72,.6,.045,.045/(792/612)),kind:'initials'};
 const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9N0AAAAASUVORK5CYII=';
 const output=await paintPDF(await blank(),[initial],signed({initial:png}),'signatures',time,number);
 const {page,raw}=await contents(output);
 assert.deepEqual(page.getSize(),{width:612,height:792});
 assert.equal(raw.split(hex).length-1,1);
 assert.equal((raw.match(/0\.6 w/g)||[]).length,1);
 assert.equal((raw.match(/ c\n/g)||[]).length,2);
 assert.match(raw,/\/Image-[\d]+ Do/);
});

test('bottom line stops before and resumes after the full number, with rounded corners',async()=>{
 const output=await paintPDF(await blank(),[field('one',.13,.6)],signed({one:'Alex Client'}),'signatures',time,number);
 const {raw}=await contents(output);
 const lines=raw.split('\n');
 const strokeStart=lines.findIndex(l=>l==='0.6 w');
 const strokeEnd=lines.indexOf('S',strokeStart);
 const commands=lines.slice(strokeStart,strokeEnd);
 const coords=(str)=>str.trim().split(/ +/).slice(0,-1).map(Number);
 const [leftEnd,rightStart,rightEnd]=commands.slice(-3).map(coords);
 assert.equal(leftEnd[1],rightStart[1]);assert.equal(leftEnd[1],rightEnd[1]);
 assert.ok(rightStart[0]>leftEnd[0]+20);assert.ok(rightEnd[0]-rightStart[0]<=3.001);
 const matrix=lines.slice(strokeEnd).find(l=>l.endsWith(' Tm'));
 const text=coords(matrix),fontSize=5.5;
 assert.ok(text[4]>leftEnd[0]);assert.ok(text[5]<leftEnd[1]);
 assert.ok(leftEnd[1]-text[5]<fontSize);
 assert.ok(raw.includes(hex));
});
