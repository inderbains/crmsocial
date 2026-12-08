# RealVolt 177 — Release preparation / integrated testing

Documentation-only release candidate checklist. No SQL, application changes, deployment or secrets required for this package. Based on the actual 170–176 ZIP inventory and installation notes, not a live repository or database inspection. User reported 176 SQL completed and 170/175B functions deployed; other installation and build statuses require confirmation.

## Order
1. Freeze current Git commit and Hostinger deployment; take database and storage backups; use a separate staging project with fake accounts and fake trust transactions. Do not copy production personal data or live secrets into staging.
2. Compare INSTALL_INVENTORY.csv with repository and migrations; use original package guides. Do not blindly overwrite files. In particular management-panel.tsx latest patch is 175C; preserve independent edits. Do not rerun migrations blindly.
3. Run npm ci and npm run build from repository root (PowerShell: npm.cmd ci; npm.cmd run build). Run npm.cmd audit --omit=dev and review findings; do not use --force automatically. Record errors and commit.
4. Run integrated tests in TEST_MATRIX.csv in order; record evidence and bug fixes. Use test-only Stripe and authorized test ad accounts. Avoid real financial mutations.
5. Confirm all launch blockers below resolved or explicitly disable unavailable features on the server before release. Never enable live billing on current pilot.

## Launch blockers
- Google sign-in provider/redirect verification, Google Ads account activation and OAuth commercial verification, Meta app production permissions and lead testing. Google Ads lead capture and campaign creation/activation/budget edits remain incomplete; Meta paid activation/full creation also pending.
- Direct email production OAuth, Microsoft test, fallback SMTP/transactional setup, lead notification worker secret and scheduling, CRM follow-up automation and deliverability.
- Billing: 175B is test-only independent checkout; brokerage quote only. 175C is read-only simulated lifecycle, not a worker or enforcement. Implement actual recurring billing, invoice reconciliation, tax, billable roster, duplicate-subscription protection, payment authorization, proration, expiry reminders, retry and server-side suspension/reactivation; distinguish manual suspension. Weekends-only grace calculation needs holiday policy.
- Full Next.js build, tenant isolation including storage and API, signed PDF verification, trust accounting regression and security review are not yet evidenced. Private buckets alone do not prove isolation.
- No combined ad currency totals or cross-platform CPL without attribution. Property marketing requires confirmation; no transaction-triggered posting.
- Website Builder / DDF excluded from current launch scope.

## Rollback
Keep original commit and deployment; use a reviewed rollback plan for database migrations, not destructive resets. Stop rollout on permission leak, financial mismatch, duplicate charge, or incorrect signer access. Disable affected feature, preserve audit logs and restore only through an authorized recovery procedure.

## First integrated test
Confirm latest Hostinger build and sign in using disposable independent agent and brokerage admin/agent accounts. Capture build log and first failure. Do not launch commercially until blocking tests pass.
