import test from 'node:test';
import assert from 'node:assert/strict';
import {correctionReason} from '../lib/transaction-review.mjs';
import {packetTexts} from '../supabase/functions/_shared/calculations.mjs';

test('unaccepted document gives an actionable reason even without manual notes',()=>{
 assert.equal(correctionReason('', ['Purchase contract']), 'Please review and correct these documents: Purchase contract.');
});
test('notes alone work even when approval is complete',()=>assert.equal(correctionReason(' Clarify the legal name ', []),'Clarify the legal name'));
test('correction reason retains notes, deduplicates labels, and ignores blanks',()=>{
 assert.equal(correctionReason('Wrong version',['Title','Title',' ','PDS']),'Wrong version\n\nPlease review and correct these documents: Title; PDS.');
 assert.equal(correctionReason(' ',[]),'');
});
const buyer={name:'Buyer Lawyer',firm:'Buyer Law',address:'Surrey',email:'buyer@example.com',phone:'604-555-0101'};
const seller={name:'Seller Lawyer',firm:'Seller Law',address:'Langley',email:'seller@example.com',phone:'604-555-0102'};
const deal={id:'file-1',kind:'Sale',address:'Test property',sale_price:1000000,buyer_name:'Buyer',seller_name:'Seller',completion_date:'2026-12-31',representation:'selling',listing_commission:0,selling_commission:15000,deposit_amount:50000,deposit_holder:'our_brokerage',gst_rate:5,buyer_lawyer:buyer,seller_lawyer:seller};
const brokerage={name:'Sample Realty'};
for(const side of ['buyer','seller'])test('completion letter to '+side+' identifies opposite lawyer without changing CIR',()=>{
 const other=side==='buyer'?seller:buyer;
 const {cir,letter}=packetTexts(deal,brokerage,side);
 assert.ok(letter.includes('Name: '+other.name));assert.ok(letter.includes('Email: '+other.email));assert.ok(letter.includes('Phone: '+other.phone));assert.ok(letter.includes('Law firm: '+other.firm));assert.ok(letter.includes('Address: '+other.address));assert.ok(!cir.includes(other.email));
});
test('missing opposing lawyer is clearly marked, no invented contact details',()=>{
 const {letter}=packetTexts({...deal,buyer_lawyer:null},brokerage,'seller');assert.match(letter,/Name: Not recorded/);assert.match(letter,/Email: Not recorded/);
});
