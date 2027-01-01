import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {fillSmartForm,smartFormValues,reviewDocumentDetails,smartFormSourceForField} from '../lib/rv271-smart-form-prefill.ts';
const deal={kind:'Listing',address:'123 Example Avenue, Surrey, BC V3S 0A1',seller_name:'Alex Example and Sam Example',client_name:'Alex Example and Sam Example',buyer_name:'',price:1250000,listing_date:'2027-01-01',listing_expiry_date:'2027-06-30',pid:'123-456-789',legal_description:'LOT 1 DISTRICT LOT 2 PLAN 3'};
const values=smartFormValues(deal,'Example Agent',{name:'Example Brokerage',address:'234 Example Road, Surrey, BC V3S 0A1',phone:'604-555-0100'});
test('listing data comes from the saved transaction, including the separate expiry and explicitly delimited address',()=>{
 assert.equal(values['Listing expiry date'],'2027-06-30');
 assert.equal(values['Property street address'],'123 Example Avenue');
 assert.equal(values['Property municipality'],'Surrey');
 assert.equal(values['Property postal code'],'V3S 0A1');
 assert.equal(values['Brokerage province'],'BC');
 const simple=smartFormValues({...deal,address:'101 Test Avenue'},'',{name:'',address:''});
 assert.equal(simple['Property street address'],'101 Test Avenue');assert.equal(simple['Property municipality'],'');
 assert.equal(simple['Property postal code'],'');assert.equal(simple['Property address'],'101 Test Avenue');
});
test('unrelated nine-page letter PDFs are never given MLS widgets by category alone',async()=>{
 const unrelated=await PDFDocument.create();for(let i=0;i<9;i++)unrelated.addPage([612,792]);
 const bytes=await unrelated.save(),result=await fillSmartForm(bytes,'Listing',null,values);
 assert.equal(result.filled,0);assert.deepEqual(result.bytes,bytes);
});
test('built-in field names are linked only on the Listing category, and commission stays manual',async()=>{
 const doc=await PDFDocument.create(),page=doc.addPage([612,792]),form=doc.getForm();
 for(const [i,name] of ['listing_date','listing_expiry_date','listing_price','commission_total_1','seller_name','property_address'].entries())form.createTextField('rv276_mls_'+name).addToPage(page,{x:30,y:700-i*30,width:400,height:20});
 const raw=await doc.save(),result=await fillSmartForm(raw,'Listing',null,values),f=(await PDFDocument.load(result.bytes)).getForm();
 assert.equal(f.getTextField('rv276_mls_listing_date').getText(),'2027-01-01');
 assert.equal(f.getTextField('rv276_mls_listing_expiry_date').getText(),'2027-06-30');
 assert.equal(f.getTextField('rv276_mls_listing_price').getText(),'$1,250,000.00');
 assert.equal(f.getTextField('rv276_mls_seller_name').getText(),deal.seller_name);
 assert.equal(f.getTextField('rv276_mls_property_address').getText(),deal.address);
 assert.equal(f.getTextField('rv276_mls_commission_total_1').getText(),undefined);
 assert.equal(smartFormSourceForField('rv276_mls_listing_price','Listing',{'rv276_mls_listing_price':''}),undefined);
 assert.equal((await fillSmartForm(raw,'Sale',null,values)).filled,0);
 assert.equal((await reviewDocumentDetails([{title:'Form',bytes:result.bytes,category:'Listing'}],deal)).rows.length,0);
});
test('actual supplied MLS contract is fully configured, with blank editable commission and preserved entries',{skip:!process.env.RV276_MLS_PDF},async()=>{
 const raw=readFileSync(process.env.RV276_MLS_PDF),original=await PDFDocument.load(raw);
 assert.equal(original.getForm().getFields().length,0);
 const r=await fillSmartForm(raw,'Listing',null,values),pdf=await PDFDocument.load(r.bytes),form=pdf.getForm();
 assert.equal(pdf.getPageCount(),9);assert.equal(form.getFields().length,41);assert.ok(r.filled>=15);
 assert.equal(form.getTextField('rv276_mls_listing_expiry_date').getText(),deal.listing_expiry_date);
 assert.equal(form.getTextField('rv276_mls_legal_description').getText(),deal.legal_description);
 assert.equal(form.getTextField('rv276_mls_property_address').acroField.getWidgets().length,8);
 const commission=form.getFields().filter(f=>f.getName().startsWith('rv276_mls_commission_'));assert.equal(commission.length,10);
 for(const field of commission){assert.equal(field.getText(),undefined);assert.equal(field.isReadOnly(),false);}
 commission[0].setText('Manually entered commission');
 const edited=await pdf.save(),reopened=await fillSmartForm(edited,'Listing',null,{...values,'Listing price':'2000000'});
 const checked=(await PDFDocument.load(reopened.bytes)).getForm();
 assert.equal(checked.getTextField(commission[0].getName()).getText(),'Manually entered commission');
 assert.equal(checked.getTextField('rv276_mls_listing_price').getText(),'$1,250,000.00');
 assert.equal(checked.getFields().length,41);
 original.setTitle('Metadata-only change');
 const resaved=await fillSmartForm(await original.save(),'Listing',null,values);
 assert.equal((await PDFDocument.load(resaved.bytes)).getForm().getFields().length,41);
});
test('Kit reads expiry from the correct saved listing terms and uses the same values for editor and download',()=>{
 const ui=readFileSync(new URL('../app/smart-forms-116.tsx',import.meta.url),'utf8');
 assert.match(ui,/from\('listing_terms'\)\.select\('expiry_date'\)\.eq\('deal_id',latest.id\)/);
 assert.match(ui,/listing_expiry_date:terms\?\.data\?\.expiry_date/);
 assert.match(ui,/transactionValues\(deal\)/);
});
