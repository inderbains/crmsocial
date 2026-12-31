import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {validateFields} from '../supabase/functions/_shared/signvolt/pdf.mjs';
import {fillSmartForm,smartFormValues} from '../lib/rv271-smart-form-prefill.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('recognized blank smart fields are filled from saved listing data; manual and unknown values remain intact',async()=>{
 const doc=await PDFDocument.create(),page=doc.addPage(),form=doc.getForm();
 for(const [i,name] of ['sellername','propertyaddress','PID','listingprice','unrecognized','realtorname','brokeragename'].entries()){const field=form.createTextField(name);field.addToPage(page,{x:20,y:50+i*40,width:300,height:22});if(name==='realtorname')field.setText('Manual edit');if(name==='brokeragename')field.enableReadOnly();}
 const input=await doc.save(),values=smartFormValues({kind:'Listing',address:'100 Example Street',seller_name:'Test Seller',buyer_name:'',client_name:'',pid:'123-456-789',price:750000},'Test Realtor',{name:'Example Brokerage',address:'Example'});
 const result=await fillSmartForm(input,'Listing',{},values);assert.equal(result.filled,4);
 const out=(await PDFDocument.load(result.bytes)).getForm();assert.equal(out.getTextField('sellername').getText(),'Test Seller');assert.equal(out.getTextField('propertyaddress').getText(),'100 Example Street');assert.equal(out.getTextField('PID').getText(),'123-456-789');assert.equal(out.getTextField('listingprice').getText(),'750000');assert.equal(out.getTextField('realtorname').getText(),'Manual edit');assert.equal(out.getTextField('unrecognized').getText(),undefined);assert.equal(out.getTextField('brokeragename').getText(),undefined);
});
test('identity routes are private and signing notifications are sequence-bound',()=>{
 const sql=read('supabase/271_listing_signing_board.sql'),edge=read('supabase/functions/signvolt/index.ts'),dates=read('app/personal-dates.tsx');
 assert.match(sql,/REVOKE ALL ON public\.rv271_listing_routes/);
 assert.match(sql,/p\.signing_order<r\.signing_order AND p\.status<>'Signed'/);
 assert.match(sql,/ON CONFLICT\(event_key\) DO NOTHING/);
 assert.match(edge,/caller\.id!==route\.internal_user_id/);
 assert.match(edge,/const internal=internalRoute\(e,r\);if\(internal\)await authorizeInternal/);
 assert.match(dates,/listingTurnToken\(n\.envelope_id\)/);
});
test('board sending requires fully signed exact PDF, explicit confirmation, brokerage admin and stable idempotency key',()=>{
 const api=read('app/api/listing-signing/route.ts');
 assert.match(api,/check\.data!==true/);
 assert.match(api,/\.eq\('status','Completed'\)/);
 assert.match(api,/b\.confirm!==true\|\|b\.hash!==e\.final_sha256/);
 assert.match(api,/createHash\('sha256'\)\.update\(bytes\).*e\.final_sha256/);
 assert.match(api,/b\.destination!==to/);
 assert.match(api,/sendBrokerage\(u\.id,brokerage,sender\.email,to,subject,[^\n]*,id,\[/);
 assert.match(api,/ignoreDuplicates:true/);
});

test('same verified account may hold exactly two different assigned roles, not duplicate identities in ordinary signing',()=>{
 const first={id:'a',name:'A',email:'agent@example.test',internal_role:'realtor',internal_user_id:'user'},second={...first,id:'b',internal_role:'broker'},third={...first,id:'c'};
 const fields=[first,second,third].map(r=>({id:r.id,recipient_id:r.id,kind:'signature',required:true,page:1,x:.1,y:.1,w:.2,h:.1}));
 assert.throws(()=>validateFields(fields.slice(0,2),[first,second],1),/different email/);
 assert.equal(validateFields(fields.slice(0,2),[first,second],1,true),true);
 assert.throws(()=>validateFields(fields,[first,second,third],1,true),/different email/);
});
test('saved signed listing kit can fulfil the listing contract requirement only with explicit user review',()=>{
 const source=read('app/staged-document-upload.tsx');
 assert.match(source,/Confirm that it contains the signed listing contract/);
 assert.match(source,/rv_link_uploaded_compliance_doc/);
 assert.match(source,/Back Office still reviews it/);
});
