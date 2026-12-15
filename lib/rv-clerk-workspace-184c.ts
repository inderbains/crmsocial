// Test account only. This browser-side prefilter is not an authorization boundary.
// Supabase validates the actual signed token and applies the database's RLS policies.
export const PILOT_SUBJECT = 'user_3NTpWvtWrlJOshHY0DpPqsSGal7';
export const PILOT_UUID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
export const PILOT_ORIGIN = 'https://realvolt.ca';
export const PILOT_ISSUER = 'https://clerk.realvolt.ca';
export const PILOT_TABLES = ['crm_contacts','crm_tasks','crm_notes'] as const;
export function requirePilotToken(token: string | null, sessionId: string, now = Math.floor(Date.now()/1000)): string {
  if (!token || token.length > 16384 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new Error('PILOT_TOKEN_UNAVAILABLE');
  let c: Record<string, unknown>;
  try { c = JSON.parse(atob(token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))); }
  catch { throw new Error('PILOT_TOKEN_INVALID'); }
  if (!c || c.iss !== PILOT_ISSUER || c.azp !== PILOT_ORIGIN || c.sub !== PILOT_SUBJECT || c.role !== 'authenticated' || c.sid !== sessionId || !/^sess_[A-Za-z0-9]+$/.test(sessionId) || 'act' in c || (c.sts !== undefined && c.sts !== 'active') || typeof c.exp !== 'number' || !Number.isSafeInteger(c.exp) || c.exp <= now) throw new Error('PILOT_TOKEN_REJECTED');
  return token;
}
// A positive identity check is required before the actual CRM mounts.
// The cross-owner probe is a smoke test; zero results do not prove all RLS is safe.
export async function checkPilotAccess(resolve:()=>Promise<unknown>, foreign:(table:typeof PILOT_TABLES[number])=>Promise<unknown>) {
  if (await resolve() !== PILOT_UUID) throw new Error('PILOT_LINK_NOT_RESOLVED');
  for(const table of PILOT_TABLES) {
    const rows = await foreign(table);
    if(!Array.isArray(rows) || rows.length !== 0) throw new Error('CROSS_OWNER_CHECK_FAILED');
  }
}
