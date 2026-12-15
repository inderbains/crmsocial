// Client-only navigation hints, not authorization or session proof.
export const OIDC_LOGOUT_PENDING = 'rv-oidc-logout-pending';
export const OIDC_TEST_UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
export const OIDC_TEST_SUBJECT = 'user_3NTpWvtWrlJOshHY0DpPqsSGal7';
export function oidcLogoutAccount(userId: string | undefined, liveKey: string | undefined): boolean {
  return userId === OIDC_TEST_UID && !!liveKey?.startsWith('pk_live_');
}
export function clerkLogoutAction(userId: string | null | undefined, sessionId: string | null | undefined): 'signed-out' | 'end-session' | 'mismatch' {
  if (!userId && !sessionId) return 'signed-out';
  return userId === OIDC_TEST_SUBJECT && !!sessionId ? 'end-session' : 'mismatch';
}
