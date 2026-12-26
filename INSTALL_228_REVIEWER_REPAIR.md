# RealVolt 228 — firm-sale reviewer repair (revised for sole-admin sales)

Run the latest `supabase/228_repair_transaction_reviewers.sql` against the **existing** RealVolt Supabase project. It is safe to rerun if an earlier revision of 228 was installed. No new project, credentials, Edge Function deployment or (if the 228 application is already deployed) additional Hostinger deployment is necessary.

- Valid existing reviewer links remain unchanged. Missing or stale links recover the agent's valid configured reviewer, or the sole eligible same-brokerage administrator other than the agent.
- A verified active brokerage administrator who is the only administrator can submit their own sale and preserve it as **Submitted**, waiting for an independent reviewer. This does not grant self-review, approval, or access to another brokerage. Existing document checks, trust operations and approval rules are retained.
- An ordinary agent without a reviewer still needs an eligible assignment.
- Once a second eligible administrator joins, rerun 228 or assign a reviewer through the brokerage's normal setup before review.

Retry the existing firm-sale submission rather than creating a duplicate. Existing uploaded documents are retained.
