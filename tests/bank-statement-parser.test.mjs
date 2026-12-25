import test from 'node:test';import assert from 'node:assert/strict';import {parseBankStatement} from '../lib/bank-statement-parser.mjs';
test('reads dated signed PDF rows and statement balances',()=>{
 const pdf=['Opening balance $1,000.00','2026-10-02 E-transfer deposit 500.00','2026-10-07 Cheque 1001 -150.00','Closing balance $1,350.00'].join('\n');
 const r=parseBankStatement(pdf,'2026-10-31');assert.equal(r.opening,1000);assert.equal(r.closing,1350);assert.equal(r.transactions.length,2);assert.equal(r.transactions.reduce((s,x)=>s+x.amount,0),350);
});
test('does not silently interpret ambiguous Canadian month/day',()=>{
 const r=parseBankStatement('11/02/2026 Interac transfer 30.00','2026-11-30');assert.equal(r.transactions.length,0);assert.equal(r.uncertain.length,1)
});
test('accepts unambiguous Canadian dates',()=>{
 const r=parseBankStatement('17/11/2026 Deposit 30.00\n11/17/2026 Cheque -20.00','2026-11-30');assert.deepEqual(r.transactions.map(x=>x.date),['2026-11-17','2026-11-17'])
});
test('rejects invalid dates rather than normalizing',()=>{
 const r=parseBankStatement('2026-02-31 Withdrawal -100.00','2026-02-28');assert.equal(r.transactions.length,0);assert.equal(r.uncertain.length,1)
});
test('running balance column is not read as the transaction amount',()=>{
 const text=['Opening balance $1,000.00','Date Description Amount Balance','2026-12-02 Deposit 500.00 1,500.00','2026-12-05 Cheque -150.00 1,350.00','Closing balance $1,350.00'].join('\n');
 const r=parseBankStatement(text,'2026-12-31');
 assert.deepEqual(r.transactions.map(x=>x.amount),[500,-150]);assert.equal(r.uncertain.length,0);
});
test('unsigned debit or credit with running balance derives direction only when arithmetic agrees',()=>{
 const r=parseBankStatement('Opening balance 1000.00\nDate Description Debit Credit Balance\n2026-12-02 Fee 150.00 0.00 850.00\n2026-12-03 Deposit 0.00 300.00 1150.00','2026-12-31');
 assert.deepEqual(r.transactions.map(x=>x.amount),[-150,300]);
});
test('multiple monetary columns without reliable balance or conflicting signed movement require review',()=>{
 const unknown=parseBankStatement('2026-12-02 Cheque -150.00 1,350.00','2026-12-31');
 assert.equal(unknown.transactions.length,0);assert.equal(unknown.uncertain.length,1);
 const wrong=parseBankStatement('Opening balance 1000.00\n2026-12-02 Cheque -150.00 1150.00','2026-12-31');
 assert.equal(wrong.transactions.length,0);assert.equal(wrong.uncertain.length,1);
});
test('yearless dates use the prior December in a January statement; impossible dates are not normalized',()=>{
 const r=parseBankStatement('Dec 31 Deposit +50.00\nJan 01 Cheque (10.00)\nFeb 31 Deposit 50.00','2026-01-31');
 assert.deepEqual(r.transactions.map(x=>[x.date,x.amount]),[['2025-12-31',50],['2026-01-01',-10]]);
 assert.equal(r.uncertain.length,1);
});
test('future dates and ambiguous unsigned debit/credit are flagged',()=>{
 const r=parseBankStatement('Date Description Debit Credit\n2026-12-02 Fee 50.00\n2026-12-03 Credit +100.00\n2027-01-01 Fee -10.00','2026-12-31');
 assert.deepEqual(r.transactions.map(x=>x.amount),[100]);assert.equal(r.uncertain.length,2);
});
