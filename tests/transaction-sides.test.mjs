import test from 'node:test';
import assert from 'node:assert/strict';
import {completedSideTotals,matchesTransactionReference,transactionSide} from '../lib/transaction-sides.mjs';
const sale={id:'1',user_id:'a',kind:'Sale',representation:'selling',review_status:'Approved',rv_stage:'Completed',rv_completed_date:'2026-06-01'};
const count=rows=>completedSideTotals(rows,'2026-01-01','2026-12-31','2026-12-25');
test('counts completed buyer and seller sides once per sale, including archived sales',()=>{
 assert.deepEqual(count([sale,sale,{...sale,id:'2',representation:'listing',rv_stage:'Archived'}]),{buyer:1,seller:1,unknown:0,total:2});
});
test('excludes listings, collapsed, unapproved, deleted, future, missing and out-of-period completion records',()=>{
 const invalid=[{kind:'Listing'},{rv_stage:'Collapsed'},{rv_stage:'Accepted offer'},{rv_stage:'Sold'},{review_status:'Draft'},{review_status:'Submitted'},{rv_deleted_at:'2026-06-02'},{rv_completed_date:'2026-12-26'},{rv_completed_date:null},{rv_completed_date:'2025-12-31'}];
 assert.deepEqual(count(invalid.map((v,i)=>({...sale,...v,id:String(i)}))),{buyer:0,seller:0,unknown:0,total:0});
});
test('counts production even if commission is unpaid; unknown sides are disclosed, not guessed',()=>{
 assert.deepEqual(count([sale,{...sale,id:'2',representation:null}]),{buyer:1,seller:0,unknown:1,total:1});
 assert.equal(transactionSide('listing'),'Seller side');assert.equal(transactionSide('selling'),'Buyer side');assert.equal(transactionSide('other'),'Side not recorded');
});
test('finds transactions using raw number, padded number, existing prefixes or address',()=>{
 const d={address:'123 River Road',kind:'Sale',transaction_number:42};
 for(const q of ['42','000042','SLE-000042','TX-000042','river',' '])assert.equal(matchesTransactionReference(d,q),true,q);
 assert.equal(matchesTransactionReference(d,'000043'),false);
 assert.equal(matchesTransactionReference({...d,transaction_number:null},'42'),false);
 assert.equal(matchesTransactionReference({...d,kind:'Listing'},'LST-000042'),true);
});
