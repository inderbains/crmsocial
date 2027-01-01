import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {newFillBox,addFillBoxes} from '../lib/rv273-smart-template.ts';
import {fillSmartForm,smartFormValues,cleanSmartFieldMap,reviewDocumentDetails,selectedDocumentPatch,normalizeSmartDate} from '../lib/rv271-smart-form-prefill.ts';
const deal={kind:'Listing',address:'101 Example Avenue',seller_name:'Original Seller',client_name:'Original Seller',buyer_name:'',price:1000000,listing_date:'2027-01-01',pid:'123-456-789',legal_description:'Lot 1, Example Plan',mls_number:'R0000001'};
const broker={name:'Example Brokerage',address:'123 Example Road'};
async function native(fields){
 const pdf=await PDFDocument.create(),p=pdf.addPage([612,792]);let y=740;
 for(const [name,value] of Object.entries(fields)){const field=pdf.getForm().createTextField(name);field.addToPage(p,{x:30,y,width:400,height:20});if(value)field.setText(value);y-=30;}
 return pdf.save();
}
test('mapped printed blanks reuse all saved transaction values and then read edited details back from PDF',async()=>{
 const blank=await PDFDocument.create();blank.addPage([612,792]);
 const sources=['Seller name','Property address','Listing price','Listing date','PID','Legal description'];
 const boxes=sources.map((_,i)=>newFillBox('Text field',1,.1,.1+i*.10,[0,0,612,792]));
 const fieldMap=Object.fromEntries(boxes.map((b,i)=>[b.name,sources[i]]));
 const raw=await addFillBoxes(await blank.save(),boxes);
 const result=await fillSmartForm(raw,'Listing',fieldMap,smartFormValues(deal,'Agent',broker));
 assert.equal(result.filled,6);const pdf=await PDFDocument.load(result.bytes),form=pdf.getForm();
 for(let i=0;i<boxes.length;i++)assert.equal(form.getTextField(boxes[i].name).getText(),smartFormValues(deal,'Agent',broker)[sources[i]]);
 assert.equal((await reviewDocumentDetails([{title:'MLS listing',bytes:result.bytes,category:'Listing',fieldMap}],deal)).rows.length,0);
 form.getTextField(boxes[0].name).setText('Updated Seller');
 form.getTextField(boxes[2].name).setText('$1,125,500.00');
 form.getTextField(boxes[3].name).setText('January 5, 2027');
 form.getTextField(boxes[4].name).setText('987654321');
 form.getTextField(boxes[5].name).setText('Lot 2, Example Plan');
 const review=await reviewDocumentDetails([{title:'MLS listing',bytes:await pdf.save(),category:'Listing',fieldMap}],deal);
 assert.equal(review.rows.length,5);assert.equal(review.warnings.length,0);
 assert.deepEqual(selectedDocumentPatch(review,{},deal),{});
 const choose=Object.fromEntries(review.rows.map(r=>[r.source,r.choices[0].key]));
 assert.deepEqual(selectedDocumentPatch(review,choose,deal),{seller_name:'Updated Seller',client_name:'Updated Seller',price:1125500,listing_date:'2027-01-05',pid:'987-654-321',legal_description:'Lot 2, Example Plan'});
});
test('native form names work, explicit mappings override aliases, and existing entries remain intact',async()=>{
 const bytes=await native({txtseller1:'Native Name',txtpid:'223344556',txtprice:'$1,400,000',txtlegaldesc:'Lot 9',listing_date:'2027-02-01',randomValue:'Not associated'});
 const r=await reviewDocumentDetails([{title:'Listing',bytes,category:'Listing',fieldMap:{txtseller1:'',randomValue:'Property address'}}],deal);
 assert.ok(!r.rows.some(x=>x.source==='Seller name'));assert.ok(r.rows.some(x=>x.source==='Property address'&&x.choices[0].value==='Not associated'));
 const filled=await fillSmartForm(bytes,'Listing',null,smartFormValues(deal,'Agent',broker));assert.equal(filled.filled,0);
 assert.deepEqual(cleanSmartFieldMap({txtpid:'PID',unknown:'not-a-source',txtprice:'',__rv273_signing_spots:[]}),{txtpid:'PID',txtprice:''});
});
test('split date inputs can be filled and reassembled, but ambiguous or invalid dates are not applied',async()=>{
 const bytes=await native({listing_date_dd:'',listing_date_mmm:'',listing_date_yyyy:''});
 const filled=await fillSmartForm(bytes,'Listing',null,smartFormValues(deal,'Agent',broker));assert.equal(filled.filled,3);
 const doc=await PDFDocument.load(filled.bytes),f=doc.getForm();assert.equal(f.getTextField('listing_date_dd').getText(),'01');assert.equal(f.getTextField('listing_date_mmm').getText(),'Jan');assert.equal(f.getTextField('listing_date_yyyy').getText(),'2027');
 f.getTextField('listing_date_dd').setText('15');const review=await reviewDocumentDetails([{title:'Listing',bytes:await doc.save()}],deal);assert.equal(review.rows[0].choices[0].value,'2027-01-15');
 assert.equal(normalizeSmartDate('01/02/2027'),null);assert.equal(normalizeSmartDate('2027-02-30'),null);assert.equal(normalizeSmartDate('15/02/2027'),'2027-02-15');
 const invalid=await native({listing_date:'02/03/2027',txtpid:'123-456',txtprice:'1,00,0'});
 const bad=await reviewDocumentDetails([{title:'Uncertain',bytes:invalid}],deal);assert.equal(bad.rows.length,0);assert.equal(bad.warnings.length,3);
});
test('conflicting forms require a choice; sale changes maintain representation identity but cannot update deposits or commission',async()=>{
 const a=await native({saleprice:'850000',sellername:'Seller A',buyername:'Buyer A',completiondate:'2027-03-01',depositamount:'5000',commission:'100000'});
 const b=await native({purchaseprice:'925000',sellername:'Seller A',buyername:'Buyer A'});
 const sale={...deal,kind:'Sale',representation:'selling',buyer_name:'Original Buyer',sale_price:800000};
 const review=await reviewDocumentDetails([{title:'Offer',bytes:a,category:'Sale'},{title:'Counteroffer',bytes:b,category:'Sale'}],sale);
 const price=review.rows.find(r=>r.source==='Sale price');assert.equal(price.conflict,true);assert.equal(price.choices.length,2);
 const patch=selectedDocumentPatch(review,{'Sale price':'925000.00','Buyer name':'Buyer A','Seller name':'Seller A','Deposit amount':'5000'},sale);
 assert.deepEqual(patch,{sale_price:925000,seller_name:'Seller A',buyer_name:'Buyer A',client_name:'Buyer A'});assert.equal(patch.deposit_amount,undefined);assert.equal(patch.commission,undefined);
});
test('review logic persists mapping, restricts writes to owner draft and compares revision before applying',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8'),ui=read('app/smart-forms-116.tsx'),ed=read('app/smart-form-editor-122.tsx'),tx=read('app/transactions.tsx');
 assert.match(ui,/field_map:cleanSmartFieldMap\(d.fieldMap\)/);assert.match(ui,/fieldMap:cleanSmartFieldMap\(r.data.field_map\)/);
 assert.match(ui,/await prepareReview\(drafts\)/);assert.match(ui,/Apply selected changes/);assert.match(ui,/\.eq\('user_id',snapshot.user_id\)\.eq\('brokerage_id',brokerageId\).*\.eq\('review_status','Draft'\)\.eq\('updated_at',snapshot.updated_at\)/);
 assert.match(ed,/Link transaction detail/);assert.match(ed,/if\(closeAfter\|\|reviewPending===true\)onClose/);
 assert.match(tx,/onTransactionSynced=\{async\(\)=>\{await reload\(true\)/);
});
