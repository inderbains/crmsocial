// Client-safe UI state only: never use these markers as proof of authentication.
export const MAIN_LOGIN_PILOT = process.env.NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT === 'true';
export const PILOT_ENTERED_KEY = 'rv-181c3a-entered';
export const PILOT_LOGOUT_KEY = 'rv-181c3a-logout-pending';
export const PILOT_DUMMY_UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
