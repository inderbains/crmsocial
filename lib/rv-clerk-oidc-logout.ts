// Client-only navigation hints, not authorization or session proof.
export const OIDC_LOGOUT_PENDING = 'rv-oidc-logout-pending';
export const OIDC_LOGOUT_SUBJECT='rv-oidc-logout-subject';
export const OIDC_TEST_UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
export const OIDC_TEST_SUBJECT = 'user_3NTpWvtWrlJOshHY0DpPqsSGal7';
export function oidcLogoutAccount(userId: string | undefined, liveKey: string | undefined): boolean {
  return userId === OIDC_TEST_UID && !!liveKey?.startsWith('pk_live_');
}
export function clerkLogoutAction(userId: string | null | undefined, sessionId: string | null | undefined, expectedSubject=OIDC_TEST_SUBJECT): 'signed-out' | 'end-session' | 'mismatch' {
  if (!userId && !sessionId) return 'signed-out';
  return /^user_[A-Za-z0-9]+$/.test(expectedSubject) && userId === expectedSubject && !!sessionId ? 'end-session' : 'mismatch';
}

export function membershipLogoutSubject(user: {email_confirmed_at?:string; identities?:Array<{provider:string;id:string;identity_data?:Record<string,unknown>}>}|null): string|undefined {
 if(!user?.email_confirmed_at)return undefined;
 const identities=user.identities?.filter(i=>i.provider==='custom:clerk-realvolt')||[];
 if(identities.length!==1)return undefined;
 const s=identities[0].identity_data?.sub;
 return typeof s==='string'&&/^user_[A-Za-z0-9]+$/.test(s)?s:undefined;
}
