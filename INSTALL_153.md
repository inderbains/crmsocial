# RealVolt 153 — Mail configuration and release verification
Baseline: source `crmsocial-main (2)(1).zip` plus updates 140–152 applied in order. This package is documentation and read-only verification only; it does not replace application code or change accounting. Do not enable live sending until the gates below pass.

## 1. Verify installation
- Back up the database and use a staging Supabase project and deployment. Pause the mail worker.
- Confirm migrations 136, 137, 138, 139, 140, 141, 142, 143, 146, 147, 149 and 150 are applied. Do not blindly rerun migrations. 144 and 153 are read-only checks, not migrations.
- Run `supabase/VERIFY_153_MAIL_READ_ONLY.sql`; inspect all missing objects, row security and grants. This is metadata only, not an authorization test.
- Confirm application patches through 152, including 148 Open House build fix and 145 production security workflow. Deploy updated Next.js first, then SignVolt and closing-packet Edge Functions with their shared dependencies. Preserve existing JWT settings.
- Resolve the reported high severity npm advisory before production. In repository with Node 22, run `npm install --package-lock-only --ignore-scripts --no-audit --no-fund`, commit the lockfile, then `npm ci`, `npm audit --omit=dev`, `npm audit`, `npm run typecheck`, `npm run build`. Review exact advisories and compatible fixes; do not use force. GitHub Actions can run the 145 workflow. Registry and live builds are not available in this package.

## 2. Login (Supabase Auth)
Use separate OAuth app registrations for login and mail authorization where possible. In Supabase Authentication > Providers configure Google and Azure (Microsoft). Copy the exact provider callback from the dashboard into the respective provider web application. In Supabase URL Configuration set Site URL to your deployed HTTPS origin and allow the exact redirect `https://YOUR-HOST/workspace?mail=onboarding` (also retain existing valid invite/reset redirects). Test email/password and invitations as well as social login. Microsoft login requests email scope. Social login is followed by optional separate mailbox consent; login alone does not grant mail sending.

## 3. Mail authorization (Google and Microsoft)
Use the exact HTTPS origin serving the application (no trailing slash). Register both web redirect URIs in the mail OAuth applications:
- `https://YOUR-HOST/api/rv-mail/callback`
- `https://YOUR-HOST/api/rv-mail/brokerage/callback`
Google Cloud Console: enable Gmail API, configure OAuth consent, create web client, add test accounts, use openid/email and gmail.send. Complete applicable verification before broad external use.
Microsoft Entra: register web application supporting intended personal and work/school accounts (mail code uses common endpoint); add delegated Microsoft Graph Mail.Send and User.Read, openid/email/profile/offline_access; create client secret. Tenant policy may require admin consent. Dedicated brokerage mailbox must authenticate directly; delegated Microsoft shared mailbox is not implemented.

## 4. Hostinger server settings
Use `ENV_153.example.txt` as checklist, not a replacement for your existing environment. Generate missing secrets locally with a secure generator; for encryption use `openssl rand -base64 32`; for bridge and worker use separate `openssl rand -hex 32`. Never rotate an existing encryption key casually: existing encrypted credentials become unreadable. Back up securely. Do not paste keys into chat or commit them to GitHub. Retain existing public Supabase URL/key and all unrelated settings.
Supabase Edge Function secrets: same RV_MAIL_ORIGIN and RV_MAIL_BRIDGE_SECRET as Hostinger. Retain existing platform mail settings APP_URL, RESEND_API_KEY, CLOSING_FROM_EMAIL for verification/system messages. Deploy signvolt and closing-packet with _shared/rv-mail-bridge.ts as applicable.

## 5. Worker
Only after manual mail tests pass, configure trusted scheduler to POST `/api/rv-mail/worker` every minute with `Authorization: Bearer <RV_MAIL_WORKER_SECRET>`. Do not put secret in URL or logs. Use the supplied local smoke-test script for an unauthenticated worker rejection check; this does not dispatch mail. Authenticated worker invocation CAN send queued emails, so use staging and controlled recipients only. Without worker, scheduled mail does not send. Reconcile unknown outcomes manually before retrying.

## 6. Staging acceptance checklist
See TEST_153.md. Start with your own secondary mailbox. Inspect Sent folder, recipient inbox/spam and Authentication-Results headers. Acceptance is not delivery. SPF/DKIM/DMARC presence alone does not prove alignment. Do not enable public Open House automation until visitor address abuse controls are reviewed. Protected PDF signing, actual bounce tracking, inbox sync, delegated shared mailboxes and bulk campaigns remain outside scope. The shared bridge authorization, key rotation, retention and full live isolation tests remain release risks. No live SQL execution, OAuth, sending, production build or current dependency scan has been performed for this package.
