# RealVolt 231 — bank reconciliation repair

This update fixes three identified issues without rewriting existing transactions, ledger entries, or payments:

1. PDF statement import RPC variable/column collision. Exact retries are idempotent, changed duplicate rows fail rather than overwriting bank evidence, and invalid rows are rejected atomically.
2. Text PDF extraction checks running-balance movements in cents, accepts signed amounts, validates exact dates and handles the December/January year boundary. Unknown or ambiguous columns require manual review. Recheck existing saved PDF previews, which may contain values from the previous parser. Scanned PDFs remain a manual/CSV workflow.
3. A user who prepared the reconciliation may sign only when they are the sole brokerage administrator and expressly attest that they are the managing broker or the managing broker's designate, record initials and give a reason. Multi-admin brokerages still require a different administrator. The server independently checks this, rejects cross-brokerage access, recomputes the amounts and records the reviewer identity/time/capacity/mode/reason. The legacy one-argument review RPC still uses its previous two-admin rule. All existing accounting, period lock and approval checks remain in place.

The sign-off attests authorization; RealVolt does not independently verify professional licensing or a brokerage's designation. Have the brokerage's managing broker/accountant confirm the review workflow meets their actual requirements.

## Local verification
- Run `node --test tests/rv219-224-accounting.test.mjs` to include the existing accounting and parser tests.
- Run `npm install --no-save --package-lock=false --ignore-scripts @electric-sql/pglite@0.6.4` in a disposable checkout (optional test dependency, not a production dependency).
- Run `node verification/rv231-bank-reconciliation.mjs` from the checkout root. This runs synthetic database tests in in-memory PostgreSQL WASM, including applying 231 twice, PDF import/retry, expense posting, matching, Trust/General reconciliation, signed period lock, EFT settlement and sole-admin authorization. No Supabase credentials or network calls are used. Alternatively set RV231_PGLITE_PATH to the absolute path of PGlite's dist/index.js in an isolated installation.
- Existing accounting fixture remains unchanged.

## Deployment / acceptance
1. Back up database and test the new migration on staging. Apply `supabase/231_bank_reconciliation_fixes.sql` atomically (it is safe to rerun). The SQL adds only nullable audit columns, repairs one RPC and adds two authorized reconciliation RPCs. No production data is rewritten.
2. Deploy the app after SQL succeeds. The legacy approval RPC remains available for older clients and still requires two administrators.
3. Use a synthetic General and Trust account with one monthly statement containing transaction amount + running balance. Review extracted dates/amounts and check the statement difference. Reimport identical rows and verify no duplicates. Check incorrect/ambiguous amount layouts need review; use CSV/manual entry when needed.
4. In a single-admin test brokerage prepare and then sign with actual authorized capacity, initials and reason; verify the signed history and frozen period. In a multi-admin brokerage verify the preparer cannot sign and a second authorized administrator can. Check ordinary agents and other brokerages cannot sign.
5. Do not initiate real funds transfers or use client data for testing.
