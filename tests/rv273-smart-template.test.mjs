import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument,degrees} from 'pdf-lib';
import {newFillBox,resizeFillBox,addFillBoxes,templateSpots,TEMPLATE_SPOTS_KEY,verifyCustomizablePDF} from '../lib/rv273-smart-template.ts';
import {fillSmartForm,smartFormValues} from '../lib/rv271-smart-form-prefill.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const bounds=[0,0,612,792];
test('ordinary PDF gains editable fields with exact coordinates and values without losing pages or existing fields',async()=>{
 const pdf=await PDFDocument.create(),p=pdf.addPage([612,792]);pdf.addPage([612,792]);p.drawText('Synthetic contract text',{x:40,y:740});
 const native=pdf.getForm().createTextField('native');native.addToPage(p,{x:30,y:500,width:200,height:20});native.setText('Original entry');
 const boxes=['Text field','Date field','Checkbox','Long text'].map((kind,i)=>newFillBox(kind,1,.1,.1+i*.15,bounds));boxes[0].value='Sample Seller';boxes[1].value='2026-12-31';boxes[2].value='Yes';boxes[3].value='First line\nSecond line';
 const result=await PDFDocument.load(await addFillBoxes(await pdf.save(),boxes)),form=result.getForm();
 assert.equal(result.getPageCount(),2);assert.equal(form.getTextField('native').getText(),'Original entry');assert.equal(form.getTextField(boxes[0].name).getText(),'Sample Seller');assert.equal(form.getTextField(boxes[1].name).getText(),'2026-12-31');assert.equal(form.getCheckBox(boxes[2].name).isChecked(),true);assert.equal(form.getTextField(boxes[3].name).getText(),boxes[3].value);assert.equal(form.getTextField(boxes[3].name).isMultiline(),true);
 const b=boxes[0],r=form.getTextField(b.name).acroField.getWidgets()[0].getRectangle();assert.ok(Math.abs(r.x-b.x*612)<.01);assert.ok(Math.abs(r.y-(1-b.y-b.h)*792)<.01);assert.ok(Math.abs(r.width-b.w*612)<.01);
 form.getTextField(b.name).setText('Edited on reopening');const reopened=await PDFDocument.load(await result.save());assert.equal(reopened.getForm().getTextField(b.name).getText(),'Edited on reopening');
 reopened.getForm().flatten();assert.equal(reopened.getForm().getFields().length,0);assert.equal(reopened.getPageCount(),2);
});
test('configured fields automatically link to saved transaction values and manual mappings take precedence',async()=>{
 const p=await PDFDocument.create();p.addPage([612,792]);const field=p.getForm().createTextField('sellername');field.addToPage(p.getPage(0),{x:10,y:10,width:100,height:20});
 const b=newFillBox('Text field',1,.1,.2,bounds),addr=newFillBox('Text field',1,.1,.3,bounds);const bytes=await addFillBoxes(await p.save(),[b,addr]);
 const values=smartFormValues({kind:'Listing',address:'100 Example Street',seller_name:'Sample Seller',buyer_name:'',client_name:''},'Sample Agent',{name:'Sample Brokerage',address:'123 Office'});
 const res=await fillSmartForm(bytes,'Listing',{[b.name]:'Seller name',[addr.name]:'Property address',sellername:''},values);assert.equal(res.filled,2);
 const form=(await PDFDocument.load(res.bytes)).getForm();assert.equal(form.getTextField(b.name).getText(),'Sample Seller');assert.equal(form.getTextField(addr.name).getText(),'100 Example Street');assert.equal(form.getTextField('sellername').getText(),undefined);
});
test('custom fields never bypass PDF protection, reject invalid geometry and duplicated names',async()=>{
 const p=await PDFDocument.create();p.addPage([612,792]);const bytes=await p.save();const b=newFillBox('Text field',1,.98,.98,bounds);assert.ok(b.x+b.w<=1&&b.y+b.h<=1);
 assert.ok(resizeFillBox(b,1,1).x+resizeFillBox(b,1,1).w<=1);
 const once=await addFillBoxes(bytes,[b]);await assert.rejects(()=>addFillBoxes(once,[b]),/Invalid fillable field/);
 await assert.rejects(()=>addFillBoxes(bytes,[{...b,x:-1}]),/Invalid fillable field/);
 p.getPage(0).setRotation(degrees(90));await assert.rejects(async()=>addFillBoxes(await p.save(),[b]),/upright pages/);
 await assert.rejects(()=>verifyCustomizablePDF(new TextEncoder().encode('not a PDF')));
});
test('only validated signature spots are reused and creation uses existing brokerage-scoped admin insert',()=>{
 const valid={id:'a',page:1,x:.1,y:.2,w:.2,h:.05,role:'Realtor',kind:'Signature'};
 assert.deepEqual(templateSpots({[TEMPLATE_SPOTS_KEY]:[valid,{...valid,role:'Unknown'},{...valid,x:Infinity},{...valid,page:0}]}),[valid]);
 const ui=read('app/smart-forms-116.tsx'),ed=read('app/smart-form-editor-122.tsx');
 assert.match(ui,/if\(!admin\|\|!templateEditor/);assert.match(ui,/\.insert\(\{brokerage_id:brokerageId,title:templateTitle\.trim\(\)/);assert.match(ui,/spots:result\.protected\?\[\]:await planListingSignatureSpots/);
 assert.match(ed,/addFillBoxes\(original,boxes\)/);assert.match(ed,/templateMode\?'Smart Form Template Editor'/);assert.match(ed,/Fill existing fields/);
});

