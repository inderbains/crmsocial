# RealVolt launch readiness — release gates

This checklist separates code verification from live configuration and acceptance. A green build is not a commercial-release signoff. Keep the existing working access and payment modes until the relevant gates pass; do not use real customer data, accounts, cards or client emails in automated tests.

## Release gate

| Gate | Required evidence before public launch |
| --- | --- |
| Complete regression suite | All application tests, type/build, isolated PostgreSQL tests and browser smoke pass for the exact release commit. Investigate failures; do not remove or weaken tests just to turn CI green. |
| Role and tenant isolation | Two separate brokerages, two agents in one brokerage, an independent agent, disabled member, signed-out visitor. Confirm private CRM, email, drafts, reminders, files, agreements, commissions and back-office access are isolated. Confirm intended public signing, listings and open-house flows remain available. |
| Transactions & accounting | Synthetic transaction through listing, offer, subject removal, review/return/resubmit, lawyer packet, completion, GST, commission, fee cap, trust and reconciliation. Verify original authorization boundaries, duplicate/retry handling and reports with brokerage administrator. No real fund transfers. |
| Signing | Desktop/mobile prepare, send, sign, initials, audit certificate, final PDF, authorized download and expired link. |
| CRM automation | Use opted-in synthetic contacts owned by test agent. Confirm preview/test send, worker invocation, delays, duplicate prevention, retry/failure, pause, opt-out and agent isolation; no customer sends until explicit enablement. Verify worker schedule and provider status independently. |
| Email and marketing | Branded sending, receiving, owner/private inbox isolation, attachments, opt-out suppression, notification, retry and Meta account scopes. Verify actual test-message delivery in authorized test inboxes. |
| Subscription billing | Confirm Stripe sandbox account first. Test checkout, signed webhook and replay, verified server-side entitlement, cancellation, trial and unpaid states, plan/seat counts, tax settings and recovery. No live charges until commercial signoff. The existing platform SaaS checkout/webhook are deliberately test-only; brokerage agent fee billing is a different flow. |
| Agent website and listings | Verify custom domain/DNS, authorized DDF or MLS feed access, responsive pages and lead capture. No unauthorized listing or sold data. |
| Operations and security | Review advisory findings with the exact database policies and function bodies, exercise signed-out and cross-account denial, enable applicable auth controls, confirm backups and restore in a separate environment, configure monitoring and an incident/rollback procedure. |
| Legal and support | Publish owner-approved privacy, terms and cookie information; confirm support inbox and response process. Drafts and request links are not final legal policies. |
| Pilot acceptance | Brokerage owner and test agents sign off on real user scenarios, with no production data changed by tests. |
| Deployment | Verify exact main commit deployed on Hostinger; run non-mutating public checks and approved isolated test-account checks. Record commit, date, owner, test evidence and unresolved risks. |

## Initial verification and follow-up

- Existing release CI covers selected application regressions, a production build, isolated database fixtures, accounting verification and touch signing with synthetic PDFs. This update runs all application regression tests and adds a desktop/mobile public-page smoke test on the isolated build.
- Production project reported healthy; read-only checks found no public client-readable base tables with RLS disabled. Anonymous brokerage identity, review, administrator and bank-evidence checks denied access. These are narrow checks, not a comprehensive penetration test.
- Review Supabase security advisory findings individually. Some public functions intentionally support signed-out forms and some authenticated functions implement legitimate guarded operations; do not blanket-revoke permissions. Review leaked-password protection and extension placement separately with the project owner.
- Existing mail/Meta database schedules were active and reported successful executions. A successful scheduler invocation is not proof of message delivery. The CRM automation job table had no records at inspection and no dedicated CRM worker schedule was found among database cron jobs; verify the external Hostinger scheduler or configure a protected equivalent in staging.
- Commercial billing needs sandbox credentials installed server-side by the owner, tested webhook endpoints, and explicit approval before live mode. Never paste credentials into tickets, repository files or chat.
- No live data, payment, automation, permission, database schema or hosting changes are made by this CI update.

## Owner-approved pilot decisions (Dec 26, 2026)

- Free brokerage pilot first. Keep the SaaS Stripe subscription checkout in test mode; public paid launch requires separate commercial billing verification.
- Retain the existing explicit brokerage-admin confirmation before sharing uploaded confidential or unverified documents with a lawyer. Generated internal records remain blocked. Confirmation is recipient-specific, resets when selections change, and is enforced again by the server on send. Authorization to share specific documents remains the brokerage's responsibility.
- The dashboard keeps three tabs. Completed personal reminders are accessible inside Reminder Dates without increasing the outstanding-reminder count.

Mark each gate passed only when the corresponding evidence is recorded. Leave the current pilot access mode in place until the owner approves launch.
