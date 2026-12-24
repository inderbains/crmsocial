# RealVolt Mobile — foundation v0.1

A separate Expo/React Native application for iPhone and Android. It does not change the website or production database. The first build includes native dashboard, CRM contacts with search and stage filtering, pipeline grouped by stage, CRM tasks and a clearly marked sample workspace. Later native modules are listed as planned, not functional.

## Start (Windows PowerShell)

1. Use Node LTS; from this directory run `npm ci`.
2. Run `npm run start` to preview the sample app. For web preview run `npm run web`. The demo uses fictional, local-only data.
3. For a custom native scheme and live login, use an EAS development build rather than Expo Go: create a free Expo account, run `npx eas-cli login`, `npx eas-cli build:configure`, then `npx eas-cli build --profile development --platform android` or `--platform ios`. Apple signing/test devices require an eligible developer account. Production Apple/Google accounts and store approval are not required for writing or browser-previewing code.

## Existing account integration — keep disabled until release gate

The app follows the checked-in RealVolt Clerk OIDC → Supabase Auth PKCE architecture, not a new Clerk instance or a third-party JWT strategy. It verifies the existing linked native Supabase user and existing active membership using `rv_clerk_membership_status_186`; CRM queries use the same `user_id` + existing row-level security. It does not enroll accounts, alter permissions, submit transactions, change any CRM data or store business records offline.

Before a native beta:
- Review Clerk/Supabase settings for the actual existing login flow; use the existing Clerk OIDC provider `custom:clerk-realvolt`. Add ONLY the exact redirect URI `ca.realvolt.mobile://auth/callback` to the authorized Supabase redirect list after confirming the package identifiers and native build. Do not change the existing web callback/provider.
- Copy `.env.example` to `.env.local`. Use only the existing project's **public publishable** key; no secrets or service role keys in a mobile build. Leave the flag `false` until authorized testing; set it `true` in an internal build only once the callback is authorized. The initial URL is hardcoded to the existing production Supabase project to prevent unintended account switching. Test with an authorized existing beta account; a staging configuration should be prepared before broad testing.
- Verify successful PKCE S256, linked Supabase user UUID equals the website's user UUID, existing membership remains active, unknown/invited/blocked accounts cannot open data, and local sign-out doesn't revoke unrelated devices. If Clerk direct OAuth requires a separate verified browser initiation, stop and adapt the approved web architecture rather than bypass account checks.
- Test backgrounding, refresh, sign-out, expired/revoked tokens and cross-user/cross-brokerage access. Repeat on both real iPhone and Android devices; verify existing RLS and membership enforcement for all future writes separately.
- Configure Apple and Google bundle/package ownership (proposed ID `ca.realvolt.mobile`) before publishing. Replace the provisional icon with the approved company logo and add privacy/store disclosures before submission.

No production configuration changes have been made. The beta sign-in gate defaults off; no backend data reads occur in demo mode.

## Checks

`npm run typecheck`, `npm test`, `npx expo export --platform android`, `npx expo export --platform ios`. Export checks verify JS bundling, not native install/signing or live authentication.
