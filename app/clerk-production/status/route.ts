import { createPublicKey, verify } from 'node:crypto';
import { request as httpsRequest } from 'node:https';
import { NextResponse } from 'next/server';
import { clerkProductionVerificationOrigin, PRODUCTION_ISSUER } from '../../../lib/rv-clerk-production-183';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
function reply(code: string, status: number) {
  return NextResponse.json({ verified: status === 200, code }, { status, headers: { 'Cache-Control': 'private, no-store' } });
}
export async function POST(request: Request) {
  const origin = clerkProductionVerificationOrigin();
  if (!origin || request.headers.get('host')?.toLowerCase() !== new URL(origin).host) return reply('DISABLED', 404);
  if (request.headers.get('origin') !== origin) return reply('ORIGIN_MISMATCH', 403);
  const bearer = request.headers.get('authorization');
  if (!bearer || bearer.length > 16384 || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)) return reply('TOKEN_MISSING_OR_INVALID', 401);
  const [h, p, s] = bearer.slice(7).split('.');
  let header, claims;
  try {
    header = JSON.parse(Buffer.from(h, 'base64url').toString('utf8'));
    claims = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
  } catch { return reply('TOKEN_PARSE_FAILED', 401); }
  if (!header || !claims || header.alg !== 'RS256' || header.typ !== 'JWT' || typeof header.kid !== 'string') return reply('TOKEN_HEADER_INVALID', 401);
  // Never use a URL or a verification key supplied by the token.
  try {
    const response = await fetch(`${PRODUCTION_ISSUER}/.well-known/jwks.json`, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(4500) });
    if (!response.ok) return reply('JWKS_HTTP_FAILURE', 503);
    const data = await response.json();
    const keys = Array.isArray(data?.keys) ? data.keys : [];
    const matches = keys.filter((k: any) => k?.kid === header.kid && k.kty === 'RSA' && (!k.alg || k.alg === 'RS256') && (!k.use || k.use === 'sig'));
    if (matches.length !== 1) return reply('SIGNING_KEY_NOT_FOUND', 401);
    const key = createPublicKey({ key: matches[0], format: 'jwk' });
    if (!verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) return reply('SIGNATURE_INVALID', 401);
  } catch { return reply('JWKS_OR_CRYPTO_FAILURE', 503); }
  if (claims.iss !== PRODUCTION_ISSUER) return reply('ISSUER_MISMATCH', 401);
  if (claims.azp !== origin) return reply('PARTY_MISMATCH', 401);
  const now = Math.floor(Date.now() / 1000);
  if (![claims.exp, claims.nbf, claims.iat].every(Number.isSafeInteger) || claims.exp <= now || claims.nbf > now + 5 || claims.iat > now + 5 || claims.exp <= claims.iat) return reply('TOKEN_TIME_INVALID', 401);
  if (typeof claims.sub !== 'string' || !/^user_[A-Za-z0-9]+$/.test(claims.sub) || typeof claims.sid !== 'string' || !/^sess_[A-Za-z0-9]+$/.test(claims.sid) || claims.act || (claims.sts && claims.sts !== 'active')) return reply('SESSION_FIELDS_INVALID', 401);
  // Keep active-session verification mandatory; use native HTTPS to avoid fetch instrumentation.
  const result = await backendSession(claims.sid);
  if (!result.ok) return reply(result.code, result.status);
  const session = result.session;
  if (session.id !== claims.sid || session.user_id !== claims.sub || session.status !== 'active') return reply('BACKEND_SESSION_NOT_ACTIVE', 401);
  return reply('VERIFIED', 200);
}
type BackendResult = { ok: true; session: { id?: string; user_id?: string; status?: string } } | { ok: false; code: string; status: number };
function backendSession(sid: string): Promise<BackendResult> {
  return new Promise(resolve => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: BackendResult) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    const fail = (code: string, status = 503) => finish({ ok: false, code, status });
    try {
      const req = httpsRequest({ hostname: 'api.clerk.com', port: 443, path: `/v1/sessions/${encodeURIComponent(sid)}`, method: 'GET', headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`, Accept: 'application/json' } }, res => {
        const status = res.statusCode ?? 0;
        if (status !== 200) {
          res.resume();
          if (status === 404) return fail('BACKEND_SESSION_NOT_FOUND', 401);
          if (status === 401 || status === 403) return fail('BACKEND_KEY_REJECTED');
          return fail(`BACKEND_HTTP_${status}`);
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', chunk => {
          body += chunk;
          if (Buffer.byteLength(body) > 262144) { fail('BACKEND_RESPONSE_TOO_LARGE'); req.destroy(); }
        });
        res.on('error', () => fail('BACKEND_RESPONSE_STREAM_FAILED'));
        res.on('aborted', () => fail('BACKEND_RESPONSE_ABORTED'));
        res.on('end', () => {
          try {
            const session = JSON.parse(body);
            if (!session || typeof session !== 'object' || Array.isArray(session)) return fail('BACKEND_RESPONSE_INVALID');
            finish({ ok: true, session });
          } catch { fail('BACKEND_RESPONSE_INVALID_JSON'); }
        });
      });
      req.on('error', (error: NodeJS.ErrnoException) => {
        const code = error.code || '';
        const allowed = ['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','SELF_SIGNED_CERT_IN_CHAIN','ERR_TLS_CERT_ALTNAME_INVALID','EPROTO'];
        fail(allowed.includes(code) ? `BACKEND_${code}` : 'BACKEND_TRANSPORT_ERROR');
      });
      timer = setTimeout(() => { fail('BACKEND_TIMEOUT'); req.destroy(); }, 12000);
      req.end();
    } catch { fail('BACKEND_REQUEST_SETUP_FAILED'); }
  });
}
