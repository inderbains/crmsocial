# Update 164B – Google Ads account diagnostics
Requires Update 164. No SQL, new secrets or reconnection required.
1. Extract this ZIP. From its root run `npx.cmd supabase functions deploy google-ads-connect --project-ref ilrylxpsbjxeluiuleyk --use-api --no-verify-jwt`.
2. Replace app/google-ads-164.tsx in GitHub. Wait for Hostinger build.
3. Open Social Studio / Connections and click Refresh accounts. Inspect the diagnostic under the customer ID.
Only allowlisted Google error codes, HTTP status and API version are stored in the existing private accounts JSON and logged. Raw responses, tokens and request headers are not exposed. Existing default-account safety rules remain unchanged. This is diagnostic-only, not a fix for an unconfirmed Google error. No billing or campaign creation required.
