import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('statement evidence is explicitly confirmed and tied to account and ending date',()=>{
 const sql=read('supabase/248_statement_evidence_and_archive.sql'),ui=read('app/office-bank-reconciliation.tsx');
 assert.match(sql,/JOIN storage.objects o ON o.bucket_id='office-bank-statements' AND o.name=s.storage_path/);
 assert.match(sql,/s.account_id=p_account AND s.brokerage_id=p_brokerage AND s.period_end=p_period/);
 assert.match(sql,/p_confirmed IS DISTINCT FROM true/);
 assert.match(sql,/rv248_assert_statement_evidence\(r.rv248_statement_id,r.account_id,r.brokerage_id,r.period_end,r.statement_balance\)/);
 assert.match(ui,/p_statement_id:evidence.id,p_confirmed:balanceAttested/);
 assert.match(ui,/confirmedBalance.trim\(\)!==''/);
 assert.match(ui,/Retain original PDF only/);
 assert.match(ui,/importCSV\(/);
});
test('private statement storage and old approval routes cannot bypass the evidence gate',()=>{
 const sql=read('supabase/248_statement_evidence_and_archive.sql');
 assert.match(sql,/split_part\(storage.objects.name,'\/',2\)/);
 assert.match(sql,/AS RESTRICTIVE FOR SELECT/);
 assert.match(sql,/AS RESTRICTIVE FOR DELETE/);
 for(const name of ['prepare_office_reconciliation','approve_office_reconciliation','sign_off_reconciliation'])assert.match(sql,new RegExp('REVOKE ALL ON FUNCTION public\\.'+name+'\\('));
});
test('archive requires actual paid payout and required, non-waived documents only',()=>{
 const sql=read('supabase/248_statement_evidence_and_archive.sql');
 assert.match(sql,/p_action='archive' and office and d.rv_stage='Completed' then if not exists\(select 1 from public.agent_payouts where deal_id=d.id and status='Paid'\) or exists\(select 1 from public.deal_requirements where deal_id=d.id and rv_required and not rv_waived and \(not verified or document_id is null\)\)/);
 assert.doesNotMatch(sql,/DROP TRIGGER.*archive/i);
});
