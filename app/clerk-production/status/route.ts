import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { clerkProductionVerificationOrigin, PRODUCTION_ISSUER } from '../../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET() {
  if (!clerkProductionVerificationOrigin()) return NextResponse.json({verified:false}, {status:404, headers});
  try {
    const {userId, sessionId, sessionClaims} = await auth();
    const verified = Boolean(userId && sessionId && sessionClaims?.iss === PRODUCTION_ISSUER && sessionClaims?.sub === userId && sessionClaims?.sid === sessionId && !sessionClaims?.act);
    return NextResponse.json({verified}, {status: verified ? 200 : 401, headers});
  } catch {
    return NextResponse.json({verified:false}, {status:503, headers});
  }
}
