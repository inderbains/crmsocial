import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {packetTexts,calculateClosing} from '../supabase/functions/_shared/calculations.mjs';
import {closingBrand,closingInlineLogo,renderClosingEmail} from '../supabase/functions/_shared/closing-brand-218.mjs';
import {closingLetterheadPDF} from '../supabase/functions/_shared/closing-letterhead-218.mjs';
const sample={name:'Example Realty',address:'123 Test Avenue\nSurrey, BC',phone:'604-555-0100'};
const logo='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHFQAAAAASUVORK5CYII=';
const brand=closingBrand(sample,{manager_name:'Morgan Taylor',color:'#195c48',logo,mime:'image/png'},'example-office@realvolt.ca');
const sale={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',kind:'Sale',address:'100 Example Avenue',sale_price:1999900,mls_number:'R123',buyer_name:'Sample Buyer',seller_name:'Sample Seller',completion_date:'2026-12-31',representation:'listing',listing_commission:20000,selling_commission:19800,deposit_amount:100000,deposit_holder:'other_brokerage',deposit_brokerage:'Cooperating Realty',gst_rate:5,seller_lawyer:{name:'Sample Counsel',firm:'Example Law',address:'456 Test Street, Surrey, BC',email:'counsel@example.test'}};
const broker={...sample,email:brand.email,manager_name:brand.manager};
test('branding selects registered brokerage details and authorized sender; blank contact fields do not create stray separators',()=>{
 assert.equal(brand.email,'example-office@realvolt.ca');assert.equal(brand.manager,'Morgan Taylor');assert.equal(brand.name,'Example Realty');
 const text=packetTexts(sale,{name:sample.name,email:brand.email},'seller').cir;
 assert.ok(text.startsWith('COMMISSION INSTRUCTION REPORT\n\nExample Realty\nexample-office@realvolt.ca\n\nProperty:'));
 assert.doesNotMatch(text,/undefined|@realvolt.ca \|/);
});
test('HTML includes the correct CID image, names, attached documents and safe escaped user text',()=>{
 const mail=renderClosingEmail(brand,'Counsel <script>','100 A & B',true,['Offer <example>.pdf']);
 assert.match(mail.html,/cid:rv-closing-logo/);assert.equal(mail.inlineLogo.content_id,'rv-closing-logo');
 assert.match(mail.html,/Counsel &lt;script&gt;/);assert.doesNotMatch(mail.html,/<script>/);
 assert.match(mail.html,/Offer &lt;example&gt;\.pdf/);assert.match(mail.html,/Morgan Taylor/);assert.match(mail.text,/example-office@realvolt.ca/);
 assert.match(mail.text,/Trust Deposit Receipt/);
 assert.equal(closingInlineLogo(closingBrand(sample,{},brand.email)),null);
});
test('letterhead includes same figures, counsel and management; deterministic PDF generation with logo',async()=>{
 const texts=packetTexts(sale,broker,'seller');assert.equal(calculateClosing(sale).ownCommission,2100000);
 assert.match(texts.cir,/21,000\.00/);assert.match(texts.cir,/41,790\.00/);assert.match(texts.letter,/Kind regards,\nMorgan Taylor\nBrokerage Administration\nExample Realty/);
 for(const text of [texts.cir,texts.letter]){const a=await closingLetterheadPDF(text,brand),b=await closingLetterheadPDF(text,brand);assert.deepEqual(a,b);const doc=await PDFDocument.load(a);assert.equal(doc.getPageCount(),1);assert.equal(doc.getAuthor(),brand.name);}
 const long=packetTexts(sale,broker,'seller','Complete as instructed. '.repeat(400)).letter;
 assert.ok((await PDFDocument.load(await closingLetterheadPDF(long,brand))).getPageCount()>1);
});
test('edge binds HTML and inline logo to the reviewed hash; server forwards only reviewed branding and archives PDFs',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const edge=read('supabase/functions/closing-packet/index.ts'),route=read('app/api/rv-mail/brokerage/closing/route.ts'),sender=read('lib/rv-brokerage-resend-182g.ts'),settings=read('app/api/rv-mail/brokerage/route.ts');
 assert.match(edge,/rpc\('rv188_mail_brand',\{p_brokerage:d.brokerage_id\}\)/);assert.match(edge,/html:rendered.html,inline_logo:rendered.inlineLogo,attachments/);
 assert.ok(edge.indexOf('html:rendered.html')<edge.indexOf('sha256Hex(canonical)'));assert.match(edge,/base64Bytes\(inlineLogo.content\)/);
 assert.match(route,/readReviewedClosingPacket\(s,log.data,id,d.data.id\)/);assert.match(route,/html\?\{html,inlineLogo\}:undefined/);
 assert.match(sender,/archiveSentFiles\('brokerage',mailId,attachments\)/);assert.match(sender,/html:branding\?\.html/);
 assert.match(settings,/rpc\('rv218_brokerage_profile',\{p_user:u.id,p_brokerage:id,p_local:local\}\)/);
});
