/** Production identity verification only. This must not grant workspace access. */
export function clerkProductionVerificationOrigin(): string | null {
  if (process.env.RV_CLERK_PRODUCTION_VERIFY !== 'true' ||
      !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_') ||
      !process.env.CLERK_SECRET_KEY?.startsWith('sk_live_') ||
      process.env.NEXT_PUBLIC_BASE_PATH) return null;
  return 'https://realvolt.ca';
}
export const PRODUCTION_ISSUER = 'https://clerk.realvolt.ca';

/** Explicitly opted-in original-workspace OAuth test, not the public login cutover. */
export function originalWorkspaceLoginEnabled(): boolean {
  return !!clerkProductionVerificationOrigin() &&
    process.env.RV_CLERK_OIDC_READY === 'true' &&
    process.env.RV_CLERK_ORIGINAL_WORKSPACE_TEST === 'true' &&
    process.env.RV_CLERK_EXISTING_TEST_DB_ENABLED === 'true';
}

/** New memberships require a separate test opt-in after the enrollment migration is installed. */
export function clerkMembershipPilotEnabled():boolean {
 return originalWorkspaceLoginEnabled() && process.env.RV_CLERK_MEMBERSHIP_PILOT === 'true';
}
