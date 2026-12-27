import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BC_GST_RATE,commissionBreakdown,calculateClosing,isBrokerageFee,brokerageFeeGST} from '../supabase/functions/_shared/calculations.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('BC listing and selling commissions use 5% GST per side',()=>{
 assert.equal(BC_GST_RATE,5);
 assert.deepEqual(commissionBreakdown(20000,15000),{listing:2000000,selling:1500000,listingGST:100000,sellingGST:75000,commission:3500000,gst:175000,total:3675000});
 assert.equal(commissionBreakdown(0,20000).total,2100000);
 assert.equal(commissionBreakdown(0.10,0.10).gst,2);
});
test('tax applies on commission not sale price or the client deposit, own-side funds unchanged',()=>{
 const d={listing_commission:20000,selling_commission:15000,gst_rate:5,sale_price:500000,deposit_amount:25000,deposit_holder:'our_brokerage',representation:'listing'};
 const c=calculateClosing(d);
 assert.equal(c.ownCommission,2100000);assert.equal(c.remittance,400000);
 assert.equal(c.deposit,2500000);assert.equal(c.gst,175000);
});
test('deal, transaction and office fees are taxable regardless of optional charge checkbox',()=>{
 for(const [cat,desc] of [['Office fee','monthly fees'],['Office deduction','deal fee'],['Other expense','transaction-fee']])assert.equal(isBrokerageFee(cat,desc),true);
 assert.equal(isBrokerageFee('Office deduction','non-taxable adjustment'),false);
 assert.equal(isBrokerageFee('Other expense','reimbursement'),false);
 assert.equal(brokerageFeeGST(499),2495);
 assert.equal(brokerageFeeGST(100),500);
 assert.equal(brokerageFeeGST(0.10),1);
});
test('legacy tax rates stay readable; UI sets GST on commission and brokerage fees',()=>{
 assert.equal(commissionBreakdown(100,0,0).gst,0);
 const post=read('app/post-firm-details.tsx'),admin=read('app/deal-admin.tsx'),office=read('app/back-office.tsx');
 assert.match(post,/p_gst_rate:BC_GST_RATE/);
 assert.match(post,/money\(preview.listingGST\)/);
 assert.match(post,/money\(preview.sellingGST\)/);
 assert.match(admin,/disabled=\{requiredFeeGST\}/);
 assert.match(admin,/gst:chargeGST\/100/);
 assert.match(office,/values.fee_gst_rate=5/);
});
test('migration adds only prospective validation, no historical backfill',()=>{
 const sql=read('supabase/247_bc_brokerage_gst.sql');
 assert.match(sql,/BEFORE INSERT OR UPDATE OF gst_rate,listing_commission,selling_commission/);
 assert.match(sql,/NEW.gst IS DISTINCT FROM round\(NEW.amount\*0.05,2\)/);
 assert.doesNotMatch(sql,/\bUPDATE\s+public\./i);
 assert.doesNotMatch(sql,/SECURITY DEFINER/i);
});
