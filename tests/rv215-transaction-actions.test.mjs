import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('conditional offer action has no Direct Sold radio or combined action',()=>{
 const actions=read('app/transaction-actions.tsx');
 assert.match(actions,/label:initialDirectSold\?'Complete Direct Sold':'Remove subjects'/);
 assert.match(actions,/if\(!initialDirectSold\)options\.push\(/);
 assert.match(actions,/const saleOutcome=initialDirectSold\?'direct_sold':'subject_removed'/);
 assert.doesNotMatch(actions,/name="sale-outcome"|Remove subjects \/ direct sold/);
});
test('Direct Sold remains available on new-sale entry, persists entry type and resumes correctly',()=>{
 const transactions=read('app/transactions.tsx');
 assert.match(transactions,/name="offer-outcome" checked=\{offerOutcome==='direct_sold'\}/);
 assert.match(transactions,/insert\(\{\.\.\.values,user_id:userId,rv215_direct_entry:directEntry\}\)/);
 assert.match(transactions,/initialDirectSold=\{\(Boolean\(active\.rv215_direct_entry\)\|\|pendingDirectSold\?\.id===active\.id\)/);
 assert.match(transactions,/Direct Sold draft/);
});
