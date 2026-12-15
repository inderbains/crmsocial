/** Explicitly enabled, test-data-only pilot for the existing development project. */
export const RV_ORIGIN = 'https://realvolt.ca';
const ISSUER = 'https://clerk.realvolt.ca';
const SUBJECT = 'user_3NTpWvtWrlJOshHY0DpPqsSGal7';
const LIVE_HOST = 'ilrylxpsbjxeluiuleyk.supabase.co';
const UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const SOURCE = 'RV184B development fixture';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Config = { url: string; key: string };
type Result = { status: number; body: Record<string, unknown> };
const fail = (status: number, code: string): Result => ({status, body:{ok:false,code}});
export function stagingConfig(env: Record<string,string|undefined>): Config | null {
  if (env.RV_CLERK_EXISTING_TEST_DB_ENABLED !== 'true' || env.RV_CLERK_PRODUCTION_VERIFY !== 'true' ||
      !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_') || !env.CLERK_SECRET_KEY?.startsWith('sk_live_') || env.NEXT_PUBLIC_BASE_PATH) return null;
  if (['NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT','RV_CLERK_PILOT_ENABLED','RV_CLERK_WORKSPACE_BRIDGE_ENABLED','RV_CLERK_WORKSPACE_PREVIEW_ENABLED','RV_CLERK_LINK_PROBE_ENABLED'].some(name => env[name] === 'true')) return null;
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') || '';
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
  if (url !== `https://${LIVE_HOST}` || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
  return {url,key};
}
// This is an early rejection filter only. Untrusted JWT claims NEVER authorize access.
// Supabase verifies the signature/expiry and executes the audited resolver under RLS.
function allowedBearer(value: string | null): value is string {
  if (!value || value.length > 16384 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value)) return false;
  try {
    const claims = JSON.parse(Buffer.from(value.split('.')[1], 'base64url').toString('utf8'));
    return claims.iss === ISSUER && claims.azp === RV_ORIGIN && claims.sub === SUBJECT && claims.role === 'authenticated' &&
      /^sess_[A-Za-z0-9]+$/.test(claims.sid || '') && !('act' in claims) &&
      Number.isSafeInteger(claims.exp) && claims.exp > Math.floor(Date.now()/1000) && (!claims.sts || claims.sts === 'active');
  } catch { return false; }
}
class StageError extends Error { constructor(public status: number, public code: string) { super(code); } }
export async function runStagingAction(request: Request, env: Record<string,string|undefined>, transport: typeof fetch = fetch): Promise<Result> {
  const cfg = stagingConfig(env);
  if (!cfg) return fail(503,'TEST_DB_NOT_CONFIGURED');
  if (request.headers.get('host')?.toLowerCase() !== new URL(RV_ORIGIN).host || request.headers.get('origin') !== RV_ORIGIN) return fail(403,'ORIGIN_REJECTED');
  const bearer = request.headers.get('authorization');
  if (!allowedBearer(bearer)) return fail(401,'PILOT_TOKEN_REQUIRED');
  let body: { action?: string; id?: string; name?: string };
  try {
    const raw = await request.text();
    if(raw.length > 1024) return fail(400,'INVALID_REQUEST');
    body=JSON.parse(raw);
    if(!body || typeof body !== 'object' || !['load','create','rename','delete'].includes(body.action || '')) return fail(400,'INVALID_ACTION');
    if(['rename','delete'].includes(body.action || '') && (typeof body.id !== 'string' || !UUID.test(body.id))) return fail(400,'INVALID_ID');
    if(body.action === 'rename' && (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 100 || /[\x00-\x1f\x7f]/.test(body.name))) return fail(400,'INVALID_NAME');
  } catch {return fail(400,'INVALID_REQUEST');}
  const newName = body.action === 'rename' ? body.name!.trim() : undefined;
  const db = async (path: string, method = 'GET', payload?: object) => {
    const response = await transport(`${cfg.url}/rest/v1/${path}`, {method,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),headers:{apikey:cfg.key,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json',Prefer:'return=representation'},...(payload ? {body:JSON.stringify(payload)} : {})});
    if(!response.ok) throw new StageError(response.status === 401 || response.status === 403 ? response.status : 502, `TEST_DB_API_HTTP_${response.status}`);
    return response.json();
  };
  try {
    const resolved = await db('rpc/rv_policy_user_uuid','POST',{});
    if (resolved !== UID) return fail(403,'PILOT_LINK_NOT_RESOLVED');
    // Check for cross-owner visibility before exposing any rows or doing any writes.
    const foreign = await db(`crm_contacts?select=id&user_id=neq.${UID}&limit=1`);
    if(!Array.isArray(foreign) || foreign.length !== 0) return fail(403,'CROSS_OWNER_CHECK_FAILED');
    if(body.action === 'create') {
      const result = await db('crm_contacts','POST',{user_id:UID,full_name:'RV184B dummy contact',source:SOURCE,communication_consent:'Opted out'});
      if(!Array.isArray(result) || result.length !== 1 || result[0].user_id !== UID || result[0].source !== SOURCE) return fail(502,'CREATE_NOT_CONFIRMED');
    }
    if(body.action === 'rename' || body.action === 'delete') {
      // Only disposable fixtures created by this pilot can be changed.
      const path = `crm_contacts?id=eq.${body.id}&user_id=eq.${UID}&source=eq.${encodeURIComponent(SOURCE)}`;
      const result = body.action === 'rename' ? await db(path,'PATCH',{full_name:newName}) : await db(path,'DELETE');
      if(!Array.isArray(result) || result.length !== 1 || result[0].id !== body.id || result[0].user_id !== UID || result[0].source !== SOURCE) return fail(409,'FIXTURE_NOT_CHANGED');
      if(body.action === 'rename' && result[0].full_name !== newName) return fail(409,'RENAME_NOT_CONFIRMED');
    }
    const rows = await db(`crm_contacts?select=id,user_id,full_name,source,stage&user_id=eq.${UID}&source=eq.${encodeURIComponent(SOURCE)}&order=created_at.desc&limit=50`);
    if(!Array.isArray(rows) || rows.some(r=>r.user_id !== UID || r.source !== SOURCE || !UUID.test(r.id))) return fail(403,'OWNER_CHECK_FAILED');
    if(body.action === 'rename' && !rows.some(r=>r.id === body.id && r.full_name === newName)) return fail(409,'RENAME_NOT_CONFIRMED');
    return {status:200,body:{ok:true,code:'TEST_CRM_CONNECTED',contacts:rows.map(r=>({id:r.id,name:r.full_name,stage:r.stage,fixture:r.source===SOURCE}))}};
  } catch (e) {
    return e instanceof StageError ? fail(e.status,e.code) : fail(503,'TEST_DB_REQUEST_FAILED');
  }
}
