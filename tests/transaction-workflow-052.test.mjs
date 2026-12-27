import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const code=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('transaction workflow has mutually exclusive agent, approved firm sale and completed office actions',()=>{
 const s=code('app/transactions.tsx');
 assert.equal((s.match(/<TransactionActions\b/g)||[]).length,3);
 assert.match(s,/!backOffice&&active\.rv_stage!=='Archived'&&!statusError&&<TransactionActions/);
 assert.match(s,/backOffice&&active\.kind==='Sale'&&active\.rv_stage==='Sold'&&active\.review_status==='Approved'&&\s*<section aria-label="Legal completion step"[\s\S]*?<TransactionActions/);
 assert.match(s,/backOffice&&active\.rv_stage==='Completed'&&<section aria-label="Closing transaction actions"[\s\S]*?<TransactionActions/);
 assert.match(s,/backOffice&&active\.kind==='Sale'&&active\.rv_stage==='Sold'&&active\.review_status==='Approved'&&\s*<section aria-label="CIR and lawyer email step"[\s\S]*?<ClosingPanel/);
 assert.match(s,/backOffice&&active\.review_status==='Submitted'&&\s*<div aria-label="Back Office document compliance review"[\s\S]*?<DirectFileReview/);
 assert.match(s,/backOffice&&active\.rv_stage==='Completed'&&<TransactionCommissionPayout/);
});
test('office keeps read-only closed files distinct from approved queue',()=>{
 const s=code('app/realvolt-workspace.tsx'),t=code('app/transactions.tsx'),a=code('app/transaction-actions.tsx');
 assert.ok(s.includes("'Closed Files'"));
 assert.ok(t.includes("if(view==='Closed Files'||view==='Closed files')return d.kind==='Sale'&&d.rv_stage==='Archived'"));
 assert.ok(t.includes("if(view==='Approved')return d.review_status==='Approved'&&d.rv_stage!=='Archived'"));
 assert.match(t,/Closed file — read only/);
 assert.match(a,/rv_close_compliant_file/);
});
test('recording payout or cheque release remains explicit within the completed-sale commission workflow',()=>{
 const a=code('app/transaction-commission-payout.tsx'),b=code('app/office-cheques.tsx');
 assert.match(a,/authorize_agent_payout/);
 assert.match(a,/gate\?\.approved/);
 assert.match(a,/checked=\{payConfirmed\}/);
 assert.match(a,/!payConfirmed\|\|!validDate\(payDay,deal\.rv_completed_date\)/);
 assert.match(a,/rv108_record_agent_payment/);
 assert.match(a,/phase==='before'\?'Trust deposit — balance to lawyer'/);
 assert.ok(b.includes("await rpc('issue_office_cheque'"));
 assert.ok(b.includes('onIssued?.(dealId)'));
 assert.ok(!b.slice(b.indexOf('async function prepare'),b.indexOf('return <><section')).includes('onIssued?.'));
});
test('completion confirmation is independent of payout but internal statement requires Paid',()=>{
 const s=code('app/compliance-closing-panel.tsx');
 assert.ok(s.includes("kind==='completion'"));assert.ok(s.includes("payout.status!=='Paid'"));
 assert.ok(s.includes("generate('completion')"));assert.ok(s.includes("generate('statement')"));
});
test('historical invalid doc verifications are revoked by migration',()=>{
 const s=code('supabase/052_workflow_and_compliance_safety.sql');
 assert.ok(s.includes('rv_verified_at = NULL'));
 assert.ok(s.includes('rv_reject_clearly_wrong_doc_verification'));
 assert.ok(s.includes("then 'Receipt of funds' else 'Sale report form'"));
});
