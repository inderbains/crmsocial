import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closingDocumentReview,validClosingAttachment,closingAttachmentFilename} from '../supabase/functions/_shared/closing-packet-217.mjs';
const doc=(name,path='agent/deal/upload.pdf')=>({name,path});
test('all supported uploaded transaction files can be selected, with deliberate authorization for non-standard documents',()=>{
 const regular=closingDocumentReview(doc('Accepted Offer.pdf'),[{verified:true,label:'Signed purchase and sale contract'}]);
 assert.equal(regular.kind,'pdf');assert.equal(regular.needsConfirmation,false);
 const extra=closingDocumentReview(doc('Sale Report.pdf'),[]);assert.equal(extra.kind,'pdf');assert.equal(extra.needsConfirmation,true);
 const sensitive=closingDocumentReview(doc('FINTRAC.pdf'),[{verified:true,label:'Signed purchase and sale contract'}]);
 assert.equal(sensitive.privateRecord,true);assert.equal(sensitive.needsConfirmation,true);
 assert.equal(closingDocumentReview(doc('ID photo.jpg')).kind,'jpeg');
 assert.equal(closingDocumentReview(doc('spreadsheet.xlsx')).kind,null);
 assert.equal(closingDocumentReview(doc('CIR.pdf','rv-system/deal/closing/seller/cir/hash.pdf')).generated,true);
 assert.equal(closingDocumentReview(doc('statement.pdf','rv-system/deal/completion/commission-01.pdf')).generated,true);
});
test('attachment bytes match the advertised supported format',()=>{
 assert.equal(validClosingAttachment('contract.pdf',Buffer.from('%PDF-1.7')),true);
 assert.equal(validClosingAttachment('contract.pdf',Buffer.from('not a PDF')),false);
 assert.equal(validClosingAttachment('receipt.png',Uint8Array.of(137,80,78,71,13,10,26,10)),true);
 assert.equal(validClosingAttachment('receipt.jpg',Uint8Array.of(255,216,255,0)),true);
 assert.equal(validClosingAttachment('notes.txt',Buffer.from('Completion instructions')),true);
 assert.equal(validClosingAttachment('notes.txt',Uint8Array.of(0)),false);
 assert.equal(validClosingAttachment('notes.txt',new Uint8Array(65537).fill(65)),false);
});
test('unique safe attachment filenames preserve the extension and reviewed provider name',()=>{
 assert.equal(closingAttachmentFilename('Title Search (1).pdf'),'Title_Search__1_.pdf');
 assert.equal(closingAttachmentFilename('Title.pdf',['title.pdf']),'Title_2.pdf');
 assert.ok(closingAttachmentFilename('a'.repeat(500)+'.pdf').length<=180);
});
test('closing bridge uses archived, hash-verified bytes, claims before delivery and preserves ordinary mail archive',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const sender=read('lib/rv-brokerage-resend-182g.ts'),bridge=read('app/api/rv-mail/brokerage/closing/route.ts'),sent=read('app/api/rv-mail/sent-files/route.ts'),edge=read('supabase/functions/closing-packet/index.ts'),panel=read('app/closing-panel.tsx');
 assert.match(sender,/if\(reviewed\)/);
 assert.ok(sender.indexOf("update({status:'unknown'")<sender.indexOf('await deliverResend'));
 assert.match(sender,/else\{\s*try\{await archiveSentFiles/);
 assert.match(bridge,/archived.count!==0/);
 assert.match(bridge,/prior.data.status!=='pending'/);
 assert.match(bridge,/readReviewedClosingPacket/);
 assert.match(sent,/eq\('brokerage_id',mail.data.brokerage_id\)/);
 assert.match(sent,/admin.data!==true/);assert.match(sent,/readReviewedClosingPacket/);
 assert.match(edge,/\.eq\('deal_id',d.id\)\.in\('id',ids\)/);
 assert.match(edge,/state.needsConfirmation&&!acknowledged.has\(doc.id\)/);
 assert.match(panel,/confirmed_document_ids:confirmations\[recipient\]\?ids:\[\]/);
 assert.match(panel,/emails accepted/);
});
