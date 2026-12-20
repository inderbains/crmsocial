import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const files=['219_closing_document_versions.sql','220_commission_controls.sql','221_completion_letter_review.sql','222_bank_entry_evidence.sql','223_selected_general_account.sql','224_cheque_prepare_gate.sql'];
const root=new URL('../supabase/',import.meta.url);
const header=`-- GENERATED from migrations 219–224. Do not edit this bundle directly.
-- STAGING FIRST. Back up the database before applying to the live project.
-- One transaction: an error rolls back the entire 219–224 schema upgrade.
BEGIN;
DO \$preflight\$
DECLARE prerequisite text;
BEGIN
 FOREACH prerequisite IN ARRAY ARRAY[
  'public.rv108_admin(uuid)',
  'public.rv108_receipt(public.deal_files)',
  'public.rv108_expected(public.deal_files)',
  'public.rv_release_gate_status(uuid)',
  'public.rv_tx_action(uuid,text,date,uuid,text)',
  'public.authorize_agent_payout(uuid,date)',
  'public.post_office_entry(uuid,uuid,date,text,numeric,text,uuid)',
  'public.audit_office_change()',
  'public.accrue_agent_fees_through(uuid,date)'
 ] LOOP
  IF to_regprocedure(prerequisite) IS NULL THEN
   RAISE EXCEPTION 'RealVolt prerequisite missing: %. Stop; verify earlier migrations.', prerequisite;
  END IF;
 END LOOP;
 IF to_regclass('public.office_eft_instructions') IS NULL
  OR to_regclass('public.rv_commission_release_approvals') IS NULL
  OR to_regclass('public.closing_deliveries') IS NULL THEN
   RAISE EXCEPTION 'Earlier accounting, compliance or closing mail migrations missing. Stop; review prerequisites.';
 END IF;
 IF EXISTS (
   SELECT 1 FROM unnest(ARRAY['rv105_receipt_ledger_id','rv108_commission_receipt_id','rv108_general_credit_id','rv_deleted_at','rv_post_firm_details_confirmed']) AS x(col)
   WHERE NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='deal_files' AND column_name=x.col)
 ) THEN RAISE EXCEPTION 'Required transaction lifecycle or Trust receipt columns missing. Stop; review prerequisites.'; END IF;
END \$preflight\$;
`;
const body=files.map(file=>{
 const original=readFileSync(new URL(file,root),'utf8');
 // Strip only the individual transaction boundaries; preserve procedural BEGINs.
 return '\n-- ===== '+file+' =====\n'+original.replace(/^BEGIN;\s*$/gm,'').replace(/^COMMIT;\s*$/gm,'').trim()+'\n';
}).join('');
const generated=header+body+"\nCOMMIT;\nSELECT 'PASS - RealVolt accounting migrations 219–224 installed' AS result;\n";
const output=fileURLToPath(new URL('deploy/219-224_back_office_upgrade.sql',root));
if(process.argv.includes('--check')){if(readFileSync(output,'utf8')!==generated)throw Error('Back-office deploy bundle is stale');console.log('Back-office deploy bundle matches migrations 219–224');}
else writeFileSync(output,generated);
