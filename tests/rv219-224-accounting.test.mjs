import test from 'node:test';import assert from 'node:assert/strict';
import {suggestBankMatches,statementMonths} from '../lib/reconciliation-suggestions.mjs';
import {brokerageAddressCandidates} from '../lib/brokerage-address.mjs';
import {nextChequeNumber} from '../lib/cheque-number.mjs';
import {paidCommissionRows,asOfBalance,spreadsheetCell,reportInRange} from '../lib/office-report-rows.mjs';
const entry=(id,amount=25,reference='',entry_date='2026-12-01',account_id='a')=>({id,amount,reference,entry_date,account_id});
test('reconciliation requires a unique matching amount and account',()=>{assert.equal(suggestBankMatches([entry('b')],[entry('l')]).length,1);assert.equal(suggestBankMatches([entry('b')],[entry('l'),entry('l2')]).length,0);assert.equal(suggestBankMatches([entry('b')],[entry('l',25,'','2026-12-01','other')]).length,0);assert.equal(suggestBankMatches([entry('b')],[entry('l',-25)]).length,0)});
test('exact reference outranks a nearby unreferenced row, mismatched refs are not suggested',()=>{const result=suggestBankMatches([entry('b',25,'Cheque 123')],[entry('l',25,'cheque-123','2026-12-07'),entry('l2'),entry('l3',25,'Cheque 124')]);assert.equal(result.length,1);assert.equal(result[0].ledger.id,'l')});
test('the monthly checklist starts at opening month',()=>assert.deepEqual(statementMonths('2026-12-31','2026-10-15'),['2026-12','2026-11','2026-10']));
test('brokerage alias candidate uses readable name and collision fallback',()=>assert.deepEqual(brokerageAddressCandidates('Gilco Real Estate','ab12cd34-ef56-7890-aaaa-bbbbccccdddd'),['gilcorealestate','gilcorealestate-ab12cd34ef56']));
test('cheques suggest next number across voided stock without crossing accounts',()=>assert.equal(nextChequeNumber([{account_id:'a',cheque_number:'0099',status:'Voided'},{account_id:'b',cheque_number:'5555'}],'a'),'0100'));
test('reports use actual payment dates, posted ledger evidence and reversals',()=>{const l=[entry('l'),{...entry('undo',-25,'','2026-12-05'),reverses_id:'l'},entry('l2')];const p=[{id:'paid',status:'Paid',paid_date:'2026-12-01',ledger_id:'l2'},{status:'Authorized',paid_date:'2026-12-01',ledger_id:'l2'},{status:'Paid',paid_date:'2026-12-01',ledger_id:'l'},{status:'Paid',paid_date:'2026-12-01',ledger_id:'missing'}];assert.deepEqual(paidCommissionRows(p,l,'2026-12-01','2026-12-31').map(x=>x.id),['paid']);assert.equal(asOfBalance({id:'a',opening_date:'2026-11-01',opening_balance:100},l,'2026-12-31'),125);assert.equal(asOfBalance({id:'a',opening_date:'2027-01-01'},l,'2026-12-31'),null);assert.equal(reportInRange('','2026-12-01','2026-12-31'),false)});
test('CSV protects text formulas without modifying signed numeric values',()=>{assert.equal(spreadsheetCell('=cmd()'),'"\'=cmd()"');assert.equal(spreadsheetCell(-25),'"-25"')});

// The existing CI command explicitly lists this test file.
import './rv225-closing-attachments.test.mjs';
import './rv225-corrections.test.mjs';
import './rv226-finalized-reports.test.mjs';

// Revised PDF parser regression checks.
import './bank-statement-parser.test.mjs';
