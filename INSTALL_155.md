# Update 155 — SignVolt PDF loading and platform verification mail
Install after Update 154. No SQL. No layout changes.

GitHub: replace app/sign-pdf.tsx, app/smart-form-editor-122.tsx and scripts/prepare-pdfjs.mjs. The existing prebuild script generates public/vendor/pdfjs/pdf.min.mjs plus the matching worker and supporting assets. No new frontend package. Redeploy Hostinger. Open /vendor/pdfjs/pdf.min.mjs and /vendor/pdfjs/pdf.worker.min.mjs on the deployed origin; both must return JavaScript, not an HTML error page. Hard refresh once and test a new dummy PDF and a saved draft. If missing, check Hostinger public asset packaging and runtime logs; do not bypass PDF validation.

Supabase: copy only supabase/functions/signvolt/index.ts from 155 over the corresponding file in the previously extracted Update 154 folder (retain its deno.json and _shared dependencies). Run from that folder:

    npx.cmd supabase functions deploy signvolt --project-ref ilrylxpsbjxeluiuleyk --use-api

Preserve existing function JWT configuration (public signer routes use the private signing token and verification code; owner actions verify the user's auth token and workspace). Do not change authorization settings blindly. Check APP_URL equals https://beige-pelican-746269.hostingersite.com with no trailing slash. PLATFORM_EMAIL_PROVIDER=gmail selects existing GMAIL_SMTP_USER and GMAIL_APP_PASSWORD. Only change that provider setting if it is already intended for platform Gmail; it is shared with other platform workflows. Resend remains supported when selected. No silent fallback. Keep RV_MAIL_ORIGIN and RV_MAIL_BRIDGE_SECRET unchanged.

Test with dummy PDF and your own addresses: connect personal Gmail (already tested), create draft, place field, send invitation, receive from personal Gmail, open private link in separate browser, request code from platform sender, reject incorrect code, verify correct code, sign, receive completed copies, review activity. Test account isolation. Avoid real client documents until security review. Protected PDFs remain unsupported by the existing signing backend. SMTP network connectivity, production bundling, database permissions and live signing not verified in this package.
