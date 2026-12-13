# RealVolt 181 — Clerk authentication pilot

**This is a development-only, isolated sign-in pilot. It is not the account migration or a replacement for the existing login.** It makes no changes to your live data, existing users, passwords, brokerage memberships, or RLS policies. Existing login stays active. The full source archive from Dec 9 was used for compatibility; Update 180 email files are not touched. No secret keys are included.

## Before installation

- If the current Supabase project contains real data, temporarily remove ONLY the newly added Clerk third-party integration from that project. Do not remove Supabase Auth or Custom OIDC. New third-party sessions can acquire the authenticated role before all existing policies and exposed RPCs have been audited. Create an isolated staging project with no client records if you want to test the database connection. Use the staging project for the Clerk integration instead.
- Use a development Clerk instance, restrict sign-up to authorized test users in the Clerk dashboard if possible, and use test accounts only. Do not enable production mode. Existing Supabase users are not automatically linked by email.
- Back up your current repository (commit/tag before applying) and work on a separate branch. Confirm `proxy.ts` is still the original agent-site rewrite (see patch). If it has additional changes, merge manually rather than overwrite. This pilot is intended for Next.js 16 and a root-path Hostinger app.

## 1. Install dependency in your current RealVolt project (PowerShell)

From the folder containing the existing `package.json`, NOT the update ZIP folder:

```powershell
npm.cmd install --save-exact @clerk/nextjs@7
```

This updates both package.json and package-lock.json. Do not overwrite either file with an older version. Do not run `create-next-app`. If npm reports peer dependency issues, stop; do not force install.

## 2. Copy the patch

Extract the ZIP. Copy the `app`, `lib`, `supabase`, `tests` folders into the project root, merging folders, and replace `proxy.ts` with the supplied file only after checking the existing one. The root `app/layout.tsx` is unchanged. This package creates a nested Clerk layout and only invokes Clerk middleware for /clerk-pilot paths. It keeps existing agent-site routing for all other paths. Do not delete any existing files. The two SQL files are optional and are NOT required for the basic pilot.

Run:

```powershell
node --test tests/rv181-clerk-pilot.test.mjs
npm.cmd run typecheck
npm.cmd run build
```

If any command fails, don't deploy. The patch was syntax-checked and source-level tests run in the preparation environment; full SDK install/build and live testing were not available there.

## 3. Hostinger environment (development/staging deployment recommended)

Keep your existing environment variables. Add the following alongside your existing Clerk test keys:

```
RV_CLERK_PILOT_ENABLED=true
RV_CLERK_PILOT_ORIGIN=https://YOUR-ACTUAL-HOSTINGERSITE.COM
```

Use your exact RealVolt URL origin, no extra path, query, or trailing spaces. For local development use `http://localhost:3000`. Do not put any keys into GitHub. The publishable key starts pk_test_; the secret starts sk_test_. The pilot is disabled unless the flag, valid origin, and development keys are all present. If your environment uses NEXT_PUBLIC_BASE_PATH, this patch intentionally stays disabled; adapt and test routes before enabling.

Commit the new code, package.json and package-lock.json to your test branch and deploy/rebuild. Then visit your existing URL with `/clerk-pilot/` appended. The original homepage/login remains unchanged.

## 4. Acceptance tests

- Existing login and agent custom-domain routing still work; pilot is not shown on normal navigation.
- Pilot shows Clerk sign-in with email/Google and supports a test user sign-up.
- After sign-in the page reports server-verified Clerk authentication; sign-out returns to the pilot login.
- Without sign-in, no protected data is shown; opening another host or disabling the flag returns 404.
- The test user appears in Clerk Users but does not gain an existing RealVolt account or access to records.
- On the staging project only, optionally verify the database token as below.

## Optional staging database check

Create a separate Supabase staging project (no production data). Add the Clerk development domain in its third-party auth panel, activate Clerk's native Supabase integration (role claim). Run `supabase/181_clerk_STAGING_ONLY.sql` ONLY there. Add these server environment variables:

```
RV_CLERK_STAGING_SUPABASE_URL=https://YOUR-STAGING-REF.supabase.co
RV_CLERK_STAGING_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

The probe rejects the existing Supabase project URL and any non-publishable key. It calls only the diagnostic function using the Clerk session token (no service role). It checks that Supabase returns the same Clerk subject. Do not run the diagnostic SQL or probe on the live database. The existing app database remains untouched.

## Next migration gate (not implemented in this patch)

RealVolt has UUID-based data ownership and auth.uid() RLS, and many direct calls to Supabase Auth. Clerk subjects are text (user_...). Before cutover, audit the actual deployed policies, grants, storage policies, RPCs, Edge Functions, session checks and all app entry points. `181_READ_ONLY_AUTH_AUDIT.sql` can help inventory the live schema (read-only, run sections individually to retain every result). Design an issuer+subject to immutable UUID mapping with controlled dual-auth proof or authorized migration; never auto-link based only on a matching email. Update all authorization checks and session lifecycle, test cross-tenant isolation, sign-out/revocation, invites, MFA, suspended accounts, private drafts, accounting and storage, then switch login on a staging deployment. No bypass using service role or fabricated Supabase tokens. Update 182 Resend is separate and not included here.

## Rollback

Set RV_CLERK_PILOT_ENABLED=false and redeploy. Revert the pilot commit if desired. Do not change or delete existing Supabase users. Clerk pilot sign-out is independent of Supabase sign-out. On the isolated staging database, remove the optional diagnostic with `drop function if exists public.rv_clerk_pilot_181_subject();`.
