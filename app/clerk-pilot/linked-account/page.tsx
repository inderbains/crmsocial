import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';

export const dynamic = 'force-dynamic';
const ISSUER = 'https://positive-pheasant-9496.clerk.accounts.dev';
const SUBJECT = 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM';
const DB = 'https://ilrylxpsbjxeluiuleyk.supabase.co';

// Temporary, fixed-account diagnostic ONLY. Never reuse this client for user data.
// No browser token, query parameter, email or request body is trusted for identity.
async function check(): Promise<string> {
  const { userId, sessionId, sessionClaims } = await auth();
  if (!userId || !sessionId) return 'Sign in through the pilot first.';
  if (userId !== SUBJECT || sessionClaims?.iss !== ISSUER ||
      sessionClaims?.sub !== SUBJECT || sessionClaims?.sid !== sessionId || sessionClaims?.act) {
    return 'BLOCKED - this is not the approved test identity.';
  }
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') !== DB || !key) {
    return 'NOT PASSED - diagnostic database configuration missing or incorrect.';
  }
  try {
    const db = createClient(DB, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await db.rpc('rv_181b6_test_link_probe');
    if (error) return 'NOT PASSED - restricted database diagnostic failed.';
    return data === true ? 'PASS - live Clerk session matches the approved Supabase test account.' : 'BLOCKED - approved mapping is absent, revoked or privileged.';
  } catch {
    return 'NOT PASSED - database diagnostic unavailable.';
  }
}

export default async function LinkedAccountTest() {
  if (clerkPilotOrigin() !== 'https://realvolt.ca' || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true') notFound();
  const result = await check();
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2>RealVolt 181B.6 - Linked account test</h2>
    <p>{result}</p>
    <p>Diagnostic only. No workspace permissions, Supabase session or access to brokerage records granted.</p>
    <a href="/clerk-pilot/">Return to Clerk pilot</a>
  </section>;
}
