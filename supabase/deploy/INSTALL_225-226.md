# RealVolt: document review, lawyer email, GST and annual fee cap

1. Back up the Supabase database. These migrations require the previous 219–224 upgrade.
2. From GitHub, open `supabase/deploy/225-226_document_review_gst.sql` (Raw), copy the whole file and run it once in the Supabase SQL Editor. Expect `PASS - RealVolt migrations 225 and 226 installed`.
3. From an updated checkout of the repository, redeploy the Edge Function:
   ```sh
   npx supabase functions deploy closing-packet --project-ref ilrylxpsbjxeluiuleyk --use-api --no-verify-jwt --import-map supabase/functions/closing-packet/deno.json
   ```
   The function authenticates its own bearer token and checks brokerage assignment. Do not change existing secrets.
4. Deploy the matching main branch on Hostinger.

Test with a controlled recipient and test sale; do not send actual client files until reviewed. The lawyer package supports PDF, PNG, JPEG and short text; other uploads remain visible but need conversion for delivery. Total raw attachment bytes including logo and generated documents must fit 10 MB. Provider acceptance is not guaranteed delivery.
Report totals use ledger-confirmed actual payouts, not projected allocations. Historical missing detail is flagged, not invented. GST eligibility and filing are not calculated. The deal fee cap is calendar-year actual completion date, before GST, and reserves authorized payouts. Existing negotiated fee settings are preserved; new agent profiles start at $499 plus GST and a $10,000 cap.
