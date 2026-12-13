import { auth, clerkClient } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { clerkPilotOrigin } from '../../../../lib/rv-clerk-pilot-181';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
const ORIGIN = 'https://realvolt.ca';
const DB = 'https://ilrylxpsbjxeluiuleyk.supabase.co';
const ISSUER = 'https://positive-pheasant-9496.clerk.accounts.dev';
const SUBJECT = 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM';
const UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const EMAIL = 'real2volt@gmail.com';
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (url: RequestInfo | URL, init?: RequestInit) => fetch(url, { ...init, cache: 'no-store' }) } };
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff' } });

// Dummy-data bridge only. No browser-supplied identity, email, or redirect.
export async function POST(request: NextRequest) {
  if (clerkPilotOrigin() !== ORIGIN || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true' || process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED !== 'true') return reply(404, { message: 'Bridge disabled.' });
  if (request.headers.get('origin') !== ORIGIN || request.headers.get('host') !== new URL(ORIGIN).host || request.headers.get('sec-fetch-site') !== 'same-origin' || request.headers.get('x-rv-bridge') !== '181c2') return reply(403, { message: 'Request origin rejected.' });
  try {
    const { userId, sessionId, sessionClaims } = await auth();
    if (!userId || !sessionId) return reply(401, { message: 'Sign in to Clerk first.' });
    if (userId !== SUBJECT || sessionClaims?.iss !== ISSUER || sessionClaims?.sub !== SUBJECT || sessionClaims?.sid !== sessionId || sessionClaims?.act) return reply(403, { message: 'Only the approved dummy Clerk account may enter.' });
    const clerk = await clerkClient();
    const [user, activeSession] = await Promise.all([clerk.users.getUser(userId), clerk.sessions.getSession(sessionId)]);
    const primary = user.emailAddresses.find(e => e.id === user.primaryEmailAddressId);
    if (user.id !== SUBJECT || user.banned || user.locked || activeSession.userId !== SUBJECT || activeSession.status !== 'active' || primary?.emailAddress.toLowerCase() !== EMAIL || primary?.verification?.status !== 'verified') return reply(403, { message: 'Clerk account or session is not eligible.' });
    const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!service || !publishable || process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') !== DB) return reply(503, { message: 'Test database configuration unavailable.' });
    const admin = createClient(DB, service, opts);
    // Existing fixed-user diagnostics recheck mapping, active account, non-admin and inactive-agent status.
    const [link, preview, factors, account] = await Promise.all([
      admin.rpc('rv_181b6_test_link_probe'), admin.rpc('rv_181c1_dummy_workspace'),
      admin.auth.admin.mfa.listFactors({ userId: UID }), admin.auth.admin.getUserById(UID)
    ]);
    if (link.error || preview.error || factors.error || account.error) return reply(503, { message: 'Existing identity checks unavailable.' });
    if (link.data !== true || !preview.data || !Array.isArray(factors.data?.factors) || factors.data.factors.length !== 0 || account.data.user?.id !== UID || account.data.user?.email?.toLowerCase() !== EMAIL || !account.data.user?.email_confirmed_at) return reply(403, { message: 'Mapping, role, or MFA eligibility check failed.' });
    // Generate a one-time link but do not send email, expose the link, or log tokens.
    const generated = await admin.auth.admin.generateLink({ type: 'magiclink', email: EMAIL });
    if (generated.error || generated.data.user?.id !== UID || !generated.data.properties?.hashed_token) return reply(503, { message: 'Could not prepare a test session. Retry later.' });
    const ordinary = createClient(DB, publishable, opts);
    const verified = await ordinary.auth.verifyOtp({ type: 'magiclink', token_hash: generated.data.properties.hashed_token });
    const session = verified.data.session;
    if (verified.error || !session || verified.data.user?.id !== UID || session.user.id !== UID) {
      if (session) await ordinary.auth.signOut({ scope: 'local' });
      return reply(503, { message: 'Could not establish the approved test session.' });
    }
    // Recheck eligibility immediately before releasing this ordinary user session.
    const again = await admin.rpc('rv_181b6_test_link_probe');
    if (again.error || again.data !== true) { await ordinary.auth.signOut({ scope: 'local' }); return reply(403, { message: 'Mapping no longer eligible.' }); }
    return reply(200, { access_token: session.access_token, refresh_token: session.refresh_token });
  } catch { return reply(503, { message: 'Bridge unavailable. No diagnostic credentials are displayed.' }); }
}
