# Update 250 — Launch experience

## Included

- Workspace getting-started checklist. Profile, first CRM contact and first transaction are detected from saved records. Branding and invitation review are explicit acknowledgements, not assertions that images or invitations were created. Independent agents never see the transaction or brokerage invitation steps. Progress persists per account; hiding the checklist never blocks workspace access.
- Help & Support includes written walkthroughs and existing RealVolt product overview clips. Signed-in users can submit questions, bugs, feature requests or billing queries and see their ticket status and owner response. Ticket text is visible to its author and the verified platform owner only.
- /admin retains the existing separate owner sign-in and email verification. It adds trial and plan assignment counts, unresolved ticket and bug-report counts, test billing-event count and a verified database response time. It does not claim paid revenue or full service uptime from sandbox billing data; connect production payment/observability services separately.
- Deal reminders dynamically derive from the current agent's saved dates and stage-specific missing required offer/firm documents. Near-term (within seven days), overdue and missing-document items appear in Reminder Dates; later milestones appear in Upcoming Dates. Old summary items are deduplicated. Existing personal reminders, CRM follow-ups, transaction alerts, stage transitions and office review are unchanged. No external email/push or background reminder job is added. No accounting records or transaction statuses are modified.

## Deployment order

1. Review the PR and deploy on a staging environment first.
2. Apply `supabase/250_launch_experience.sql` against the existing database after the previous numbered SQL migrations. It is additive and transactional.
3. Validate the authenticated and verified owner experience before deploying the matching Next.js source.
4. Verify existing transactions, inbox, registration and admin flows; inspect RLS/security advisories.
5. Merge and deploy to production only after staging validation.

## Verification

Run `npm test` and `npm run typecheck` from a complete checkout. The targeted 250 tests also cover the existing dashboard navigation and reminder history when run together:

```sh
node --test tests/rv250-launch-experience.test.mjs tests/rv243-workspace-navigation.test.mjs tests/rv246-reminder-history.test.mjs
```

For the SQL integration fixture, use a fresh disposable PostgreSQL **cluster/database only** (not an existing RealVolt or production database). It mocks owner verification for the new policies and uses synthetic records.

```sh
psql -v ON_ERROR_STOP=1 -f tests/sql/rv250-launch-fixture.sql
psql -v ON_ERROR_STOP=1 -f supabase/250_launch_experience.sql
psql -v ON_ERROR_STOP=1 -f tests/sql/rv250-launch-experience.sql
```

The SQL tests require PostgreSQL and an isolated fixture database. They are not a substitute for production-schema staging tests. Verify unauthorized ticket reads/updates, owner code expiry, user isolation, date changes, document upload, archive and existing workspace behavior with live staging sessions. No live payments or production migration are part of this PR.
