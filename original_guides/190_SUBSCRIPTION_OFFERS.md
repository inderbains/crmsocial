# Update 16A: subscription offers and test checkout (190)
**Draft only. Not a release of automatic registration.** Existing #15 approval, brokerage invitations, OAuth and workspace admission remain unchanged. Never open public Clerk signup yet.

- Extend the single existing 088 plan catalogue, not a parallel set of monthly prices. Default annual discount is two months; trial disabled by default (set 30 days per plan in Super Admin). Monthly and annual prices are CAD; brokerage price is per agent. No existing Stripe price/subscription is modified.
- Public Get Started plan and billing selection no longer requires a page refresh. It explicitly says online paid registration isn't available yet. Invited registrations still use their old route.
- Owner can edit prices, discounts and trial duration via Plans & account controls → New membership offers. A verified platform owner session is required for every write. No card data is stored.
- Existing owner-only independent-account test checkout supports month/year and trials; trial requires card. It derives prices on the server. Brokerage seat estimates only; no brokerage checkout yet. Existing webhook remains test-only and never grants access.

## Staging checklist
1. Verify prior migrations 088, 175B and 189 on a disposable or staging DB. Run migration 190 there. Verify anonymous public offer reads, denied anonymous and non-owner writes, owner writes and persisted settings.
2. Deploy draft branch to staging; set test Stripe credentials on the existing edge function. Redeploy rv-saas-checkout. Verify monthly and yearly totals and card-required trial with test cards only, plus existing agent invitations. Check no actual charges or automatic entitlement changes. Current production Clerk restrictions stay unchanged.
3. Before public enrollment, implement durable checkout intents bound to the verified Clerk/Supabase identity, signed and idempotent Stripe fulfillment (including confirmed trial/payment status), atomic workspace creation via the existing secure enrollment path, billing lifecycle, seat counts, cancellation, taxes and RLS admission across direct APIs. Test orphaned/expired/replayed sessions, failures and duplicate webhook deliveries. Preserve existing accounts and agent invitations; no manual approval of new paying accounts in final public flow.
4. Keep main and production unchanged until CI, real staging database, Clerk and Stripe tests pass and all entitlement checks are reviewed. No payment setup/secret should be committed to the repository.
