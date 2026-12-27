import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculateAgentPerformance} from '../lib/agent-performance.ts';
import {cents,paidCardFeeTotals} from '../lib/agent-reports.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const workspace=read('app/realvolt-workspace.tsx');
const account=read('app/agent-account.tsx');
const transactions=read('app/transactions.tsx');
const summary=read('app/agent-performance-summary.tsx');
const nav=workspace.match(/const navItems=(.*?);\n/)[1];
const renderModes=account.match(/const showProfile=(.*?),showFinancial=(.*?);/);
const mode=view=>new Function('view','return ['+renderModes[1]+','+renderModes[2]+']')(view);

test('profile no longer has a redundant connected email link, and personal reports sit immediately by GST',()=>{
 const list=page=>new Function('page','onHome','inMailbox','isBrokerageAdmin','backOfficeMenus','socialPages','return '+nav)(page,false,false,false,[],[]);
 assert.deepEqual(list('My profile & billing'),['My profile & billing','Appearance & Theme']);
 const tx=list('Transactions');
 assert.equal(tx[tx.indexOf('Yearly GST report')-1],'Agent earnings & fees');
 assert.ok(tx.includes('Commission report'));
 assert.ok(tx.includes('Deductions & expenses'));
 assert.match(transactions,/\['Commission earned to date','Commission report','Yearly GST report','Deductions & expenses'\].includes\(view\)/);
});

test('existing membership gate covers the new financial reports and independent profile remains complete',()=>{
 const line=workspace.split('\n').find(l=>l.includes('view="financial"'));
 const guard=line.match(/\{\((.*?)\)&&\(/)[1];
 const permit=new Function('page','hasBrokerage','isBrokerageAdmin','sectionView','return '+guard);
 assert.equal(permit('Transactions',true,false,'Agent earnings & fees'),true);
 assert.equal(permit('Transactions',true,true,'Agent earnings & fees'),true);
 assert.equal(permit('Transactions',false,false,'Agent earnings & fees'),false);
 assert.equal(permit('Back Office',true,false,'Review queue'),false);
 assert.equal(permit('Back Office',true,true,'Review queue'),true);
 assert.equal(permit('Back Office',true,true,'Agent earnings & fees'),false);
 assert.match(line,/page==='Transactions'&&sectionView==='Agent earnings & fees'\?<AgentAccount key=\{user.id\+':financial'\} userId=\{user.id\} notify=\{notify\} view="financial"/);
 assert.match(workspace,/view=\{hasBrokerage\?'profile':'all'\}/);
 assert.deepEqual(mode('all'),[true,true]);
 assert.deepEqual(mode('profile'),[true,false]);
 assert.deepEqual(mode('financial'),[false,true]);
});

test('only the financial view shows existing earnings, fee plan and payment history',()=>{
 assert.match(account,/\{showFinancial&&<>\{profiles.some\(p=>p.user_id===userId\)&&<AgentPerformanceSummary/);
 assert.match(account,/\{showFinancial&&<><p>Agent split:[^\n]+Monthly office fee:/);
 assert.match(account,/\{showFinancial&&<section className="panel"[^>]+>\s*<h2>Monthly fees<\/h2>/);
 assert.match(account,/<h2>Commission payments<\/h2>/);
 assert.match(summary,/calculateAgentPerformance\(deals,allocations,payouts,period,today\)/);
 assert.match(account,/cad\(cents\(b.amount\)\+cents\(b.gst\)\)/);
 assert.match(account,/cad\(cents\(p.net\)\)/);
});

test('profile continues to manage subscriptions, GST/payment details, agreements and password',()=>{
 assert.match(account,/\{showProfile&&<>\{trial&&[\s\S]*?<AgentMarketingEditor userId=\{userId\}/);
 const actions=account.split('\n').find(l=>l.includes("card(p.id,'checkout')"));
 assert.match(actions,/\{showProfile&&<>/);
 for(const text of ["card(p.id,'checkout')","card(p.id,'portal')","<BrokerageAgreementPanel","complete_my_agent_details","GST registration number","Save payment profile"]) assert.ok(actions.includes(text),text);
 assert.match(account,/\{showProfile&&<section className="panel"[^>]+><details><summary>Set your account password/);
 assert.match(account,/db.auth.updateUser\(\{password\}\)/);
});

test('report data and deal allocation reads retain existing account ownership and profile filters',()=>{
 assert.match(account,/p.user_id===userId\|\|p.status==='Invited'&&p.email===me.data.user\?\.email\?\.toLowerCase\(\)/);
 assert.match(account,/if\(!showFinancial\|\|!current\)/);
 assert.match(account,/\.eq\('user_id',userId\)\.eq\('brokerage_id',current.brokerage_id\)/);
 assert.match(account,/from\('agent_commission_allocations'\)\.select\('deal_id,commission_before_gst'\)\.in\('deal_id',ids\)/);
 assert.match(account,/payouts=\{payouts.filter\(p=>profiles.some\(a=>a.user_id===userId&&a.id===p.profile_id\)\)\}/);
 assert.match(account,/bills.filter\(b=>profiles.some\(p=>p.id===b.profile_id\)\)/);
 assert.match(account,/payouts.filter\(a=>profiles.some\(p=>p.id===a.profile_id\)\)/);
 assert.match(account,/if\(!showFinancial\)\{setBills\(\[\]\);setPayouts\(\[\]\);return;\}/);
});

test('the original summary calculation still separates earnings, verified paid and authorized net payouts',()=>{
 const deals=[
  {id:'listing',kind:'Listing',listing_date:'2026-12-01'},
  {id:'complete',kind:'Sale',review_status:'Approved',rv_stage:'Completed',rv_firm_date:'2026-12-02',rv_completed_date:'2026-12-15',sale_price:900000},
  {id:'sold',kind:'Sale',review_status:'Submitted',rv_stage:'Sold',rv_firm_date:'2026-12-20',sale_price:700000},
  {id:'conditional',kind:'Sale',rv_stage:'Accepted offer',sale_price:500000}
 ];
 const earned=[{deal_id:'complete',commission_before_gst:18000},{deal_id:'sold',commission_before_gst:10000}];
 const payouts=[{deal_id:'complete',status:'Paid',net:16723.45,paid_date:'2026-12-16'},
  {deal_id:'sold',status:'Authorized',net:8100,created_at:'2026-12-21'},
  {deal_id:'someone-else',status:'Paid',net:99999,paid_date:'2026-12-20'}];
 const out=calculateAgentPerformance(deals,earned,payouts,'year','2026-12-26');
 assert.deepEqual(out,{listings:1,firmSales:2,completedSales:1,volumeCents:160000000,earnedCents:1800000,missingAllocations:0,paidCents:1672345,authorizedUnpaidCents:810000});
});
test('existing monthly fees include recorded GST and only paid cards count in paid-card totals',()=>{
 const fees=[{id:'1',billing_month:'2026-12-01',category:'Software fee',amount:49.99,gst:2.5,status:'Card paid',collection_method:'Credit card'},
  {id:'2',billing_month:'2026-12-01',category:'Office fee',amount:100,gst:5,status:'Outstanding',collection_method:'Credit card'}];
 assert.equal(cents(fees[0].amount)+cents(fees[0].gst),5249);
 assert.deepEqual(paidCardFeeTotals(fees,'2026-12-26','2026'),{amount:4999,gst:250});
});
