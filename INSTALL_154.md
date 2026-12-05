# RealVolt 154 — Email navigation and Edge deployment
Baseline: uploaded full source through 139, overlaid patches 140–152. Live GitHub contents not verified. Back up current files and compare any later local edits before replacing.

## Hostinger / GitHub
Replace app/realvolt-workspace.tsx, app/email-center.tsx, app/brokerage-mail-147.tsx. Redeploy. No SQL migration or new Hostinger credentials. Keep existing Gmail connection and encryption key. Email Centre is now a workspace entry; My profile & billing has a shortcut. Social Studio Email & Alerts retains marketing drafts and a shortcut. Brokerage Mailbox is under Back Office > Brokerage Administration, visible only to verified admins. The brokerage API remains unchanged; 403/503 are now distinguished in the UI, not bypassed. If admin receives 403 verify membership, confirmed user, active status and rv147_admin permissions; if 503 verify migrations 147/150 and tables. Do not grant agent access.

## Supabase deployment (separate from GitHub)
Copy supplied function folders and _shared to the repository root supabase/functions (merge, do not delete other folders). Keep existing config; supplied config is reference, not a replacement for custom settings. Use Supabase CLI from the repo root after login and linking the correct project (supabase login; supabase link --project-ref YOUR_PROJECT_REF). Use a staging project first. SignVolt and closing-packet use their deno.json import mappings and shared files; deploy with CLI rather than pasting index.ts alone. Existing config disables gateway JWT verification for these two because signer public token actions and internal user verification are implemented in code. Never disable auth on other routes blindly.

```
supabase functions deploy signvolt --no-verify-jwt
supabase functions deploy closing-packet --no-verify-jwt
```
SignVolt additionally requires APP_URL (exact HTTPS app origin), RESEND_API_KEY and CLOSING_FROM_EMAIL (verified Resend sender for signer codes/system mail). Keep RV_MAIL_ORIGIN and matching RV_MAIL_BRIDGE_SECRET. Do not expose values or overwrite working secrets. SignVolt invitations use connected agent mailbox via bridge; verification email uses Resend. Deploying alone does not resolve protected PDF limitations. Test with dummy unsigned unencrypted PDF and owned email addresses. Verify all sign migrations through 141, use read-only checks first. Verify closing packet with dummy approved transaction and manual send only. Do not send actual client documents yet.

Optional functions included for later separate review: meta-connect (requires META_APP_ID/META_APP_SECRET and callback setup, public GET OAuth callback; see existing config_meta_snippet), platform-account-control (requires platform admin migrations and explicit authorization tests). Do not deploy these until reviewed and needed; billing-webhook intentionally excluded. Existing agent-office and platform-admin-email not replaced. No accounting logic modified.

## Validation
Three UI files passed TypeScript transpilation/syntax check only. No full typecheck/build, Deno bundle, CLI deployment, live database permissions or mail tests performed here. Verify Hostinger build and correct user isolation, OAuth return navigation, connected Gmail and direct test, then admin-only shared mailbox and SignVolt. Existing reported dependency vulnerabilities must be resolved before real client use.
