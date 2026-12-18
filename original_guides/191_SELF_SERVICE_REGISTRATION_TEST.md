# 16B — Self-service registration without Stripe
This is a no-charge, limited test. It does not create a Stripe subscription, collect cards, start an advertised paid trial, or authorize future automatic billing. Test enrollments are tracked separately so later payment authorization can be requested. Existing account and invitation paths stay intact.
 
## Test deployment checklist
1. Verify 189 and 190 have been applied on the test DB. Apply migration 191. The registration test is closed by default.
2. Deploy the reviewed branch in a controlled environment with existing Clerk production membership pilot settings. The existing canonical OAuth flow is pinned to realvolt.ca and its native DB, so staging must be configured and isolated before admitting public identities; do not simply enable public signup on the existing production Clerk project without auditing direct Auth/API and RLS admission paths. Set server env RV_SELF_SERVICE_TEST=true for the controlled test. 
3. Super Admin → Plans & account controls → Self-service registration test → Open registration test. This opens a 7-day, maximum 10-new-account window without individual approvals. Test account emails should not be existing legacy identities, prior approval rows or pending brokerage invitations. Both membership plans must be enabled.
4. Clerk must allow account creation by fresh test identities. If restricted to invitations, use an isolated Clerk test configuration or controlled signup allowlist for the test identities; no RealVolt Super Admin registration approval is required. Test email verification and both plan types, monthly/yearly preference, profile completion, and sign out/sign in again.
5. Close the test after successful enrollment. The enrolled complimentary test workspaces remain active; no fees will be automatically collected. Do not enable general public signup until database-level admission for all direct Auth/API routes is reviewed and payment-backed activation is implemented. Existing brokerage invitations continue normally.
 
## Future paid activation
Use server-verified Stripe checkout, signed idempotent fulfillment and subscription lifecycle. No test customer can be converted to a paying subscription without agreeing to current billing terms and supplying a payment method.
