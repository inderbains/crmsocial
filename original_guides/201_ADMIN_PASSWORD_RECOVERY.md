# RV201 — Platform owner password recovery
Adds a password-reset link to the separate Super Admin login. No SQL migration or service-role credential is needed. Public Clerk registration, existing membership enrollment and Stripe are unchanged.

## Production prerequisites
1. In the existing RealVolt Supabase project, open Authentication → URL Configuration → Redirect URLs. **Add exactly** `https://realvolt.ca/admin/reset-password/`. Retain all existing redirect URLs and site URL. Do not add a broad wildcard or change authentication restrictions.
2. Confirm the Supabase Reset Password email template uses the standard `{{ .ConfirmationURL }}` recovery link, and the email provider can deliver to the existing platform owner. Do not share SMTP passwords, recovery links or tokens. Avoid modifying shared templates unless actually needed.
3. Deploy the reviewed application update. Visit `https://realvolt.ca/admin/` → Forgot password? → enter the registered owner email → Send reset link. Follow the email link and verify it lands on the canonical reset route.
4. Set a fresh strong password (at least 12 characters). The recovery page checks the Supabase user and existing platform owner permission, then updates the Auth password without altering the account or its roles. The recovery session is isolated and discarded.
5. Sign in separately at /admin/ with the new password; complete the existing six-digit email verification. Verify an expired/used reset link fails, ordinary sign-in and invitation links cannot enter the recovery form, and existing workspace sessions/storage are not read by this feature.

## Security
Never add a recovery route that auto-opens the dashboard. Do not disable the existing password-method check or six-digit email verification. All recovery links and passwords remain private; Supabase manages expiration and delivery throttling. Test the live email transport only using the platform owner's own authorized mailbox. Supabase password changes can invalidate existing sessions; sign in again if needed.
