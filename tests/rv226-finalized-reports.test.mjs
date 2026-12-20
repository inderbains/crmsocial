import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {finalizedBreakdown,finalizedTotals,payoutFileLabel,reportPeriod,commissionXlsx} from '../lib/finalized-commissions.mjs';
const p={gross:16000,gst:800,deductions:523.95,net:16276.05,snapshot:{charges:[{description:'Deal fee — saved agent plan',amount:499,gst:24.95,rv220_plan_fee:true},{description:'Zero',amount:0,gst:0}],monthly_bills:[]}};
test('paid snapshot has the requested $16,276.05 example, identifies GST and hides zero lines',()=>{
 const r=finalizedBreakdown(p);
 assert.equal(r.complete,true);assert.equal(r.gross,1600000);assert.equal(r.commissionGST,80000);assert.equal(r.dealFee,49900);assert.equal(r.dealFeeGST,2495);assert.equal(r.deductions,52395);assert.equal(r.net,1627605);assert.equal(r.lines.length,1);
});
test('recurring fees do not count as deal fees and duplicated reserved rows count once',()=>{
 const b={category:'Office fee',billing_month:'2026-12-01',amount:100,gst:5},r=finalizedBreakdown({...p,deductions:628.95,net:16171.05,snapshot:{charges:[...p.snapshot.charges,{description:'Office fee — 2026-12-01',amount:100,gst:5}],monthly_bills:[b]}});
 assert.equal(r.complete,true);assert.equal(r.dealFee,49900);assert.equal(r.otherFees,10000);assert.equal(r.feeGST,2995);assert.equal(r.net,1617105);assert.equal(finalizedTotals([r]).net,1617105);
});
test('legacy missing breakdown never fabricates formerly paid GST or deductions',()=>{
 const r=finalizedBreakdown({...p,snapshot:{}});assert.equal(r.complete,false);assert.equal(r.net,1627605);assert.equal(r.dealFee,null);assert.equal(r.feeGST,null);assert.equal(finalizedTotals([r]).unitemized,1);
});
test('quarter preset and stable sale reference',()=>{assert.deepEqual(reportPeriod('2026-12-20','quarter'),['2026-10-01','2026-12-20']);assert.equal(payoutFileLabel('3'),'SLE-000003');assert.equal(new DataView(commissionXlsx([['File','Paid'],['SLE-000003',16276.05]]).buffer).getUint32(0,true),0x04034b50)});
test('server protects cap and restricts finalized report to authorized brokerage or own profile',()=>{
 const sql=fs.readFileSync('supabase/226_annual_deal_cap_gst_reports.sql','utf8');
 assert.match(sql,/rv226_annual_deal_cap BETWEEN 0 AND 10000/);
 assert.match(sql,/p.status IN \('Authorized','Paid'\)/);assert.match(sql,/p.deal_id IS DISTINCT FROM p_exclude/);
 assert.match(sql,/least\(a.rv220_deal_fee,greatest\(0,a.rv226_annual_deal_cap-used\)\)/);
 assert.match(sql,/round\(allowed_fee\*0.05,2\)/);
 assert.match(sql,/NOT p_office AND a.user_id=auth.uid\(\)/);
 assert.match(sql,/p_office AND p.brokerage_id=public.current_brokerage\(\) AND public.is_brokerage_admin/);
 assert.match(sql,/l.amount=-p.net/);
});
test('the single deploy script and piped PostgreSQL fixture use identical source migrations',()=>{
 const bundle=fs.readFileSync('supabase/deploy/225-226_document_review_gst.sql','utf8');
 for(const p of ['supabase/225_targeted_document_corrections.sql','supabase/226_annual_deal_cap_gst_reports.sql']){
  const source=fs.readFileSync(p,'utf8');
  assert.ok(bundle.includes(source.slice(source.indexOf('BEGIN;')+6,source.lastIndexOf('COMMIT;')).trim()));
 }
 assert.ok(fs.readFileSync('tests/sql/rv219-224-accounting.sql','utf8').includes('-- BEGIN GENERATED 225-226 SQL\n'+bundle.trimEnd()+'\n-- END GENERATED 225-226 SQL'));
});
