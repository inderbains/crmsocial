import { clerkClient } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { clerkProductionVerificationOrigin, PRODUCTION_ISSUER } from '../../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
function reply(code: string, status: number) {
  return NextResponse.json({ verified: status === 200, code }, { status, headers });
}
export async function POST(request: Request) {
  const origin = clerkProductionVerificationOrigin();
  if (!origin || request.headers.get('host')?.toLowerCase() !== new URL(origin).host) return reply('DISABLED', 404);
  if (request.headers.get('origin') !== origin) return reply('ORIGIN_MISMATCH', 403);
  const bearer = request.headers.get('authorization');
  if (!bearer || !/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)) return reply('TOKEN_MISSING', 401);
  try {
    const client = await clerkClient();
    const tokenRequest = new Request(`${origin}/clerk-production/status/`, { headers: { authorization: bearer } });
    const result = await client.authenticateRequest(tokenRequest, { authorizedParties: [origin], acceptsToken: 'session_token' });
    const session = result.toAuth();
    if (!session || !session.userId || !session.sessionId || !session.sessionClaims) return reply('TOKEN_REJECTED', 401);
    const claims = session.sessionClaims;
    if (claims.iss !== PRODUCTION_ISSUER) return reply('ISSUER_MISMATCH', 401);
    if (claims.azp !== origin) return reply('PARTY_MISMATCH', 401);
    if (claims.sub !== session.userId || claims.sid !== session.sessionId || claims.act) return reply('SESSION_MISMATCH', 401);
    return reply('VERIFIED', 200);
  } catch {
    return reply('SERVER_VERIFICATION_FAILED', 503);
  }
}
