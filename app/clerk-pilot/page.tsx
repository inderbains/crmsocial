import { SignIn, SignOutButton } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

// Optional isolated database check. Never sends Clerk tokens to the existing database.
async function stagingProbe(userId: string, getToken: () => Promise<string | null>): Promise<string> {
  const url = process.env.RV_CLERK_STAGING_SUPABASE_URL;
  const key = process.env.RV_CLERK_STAGING_SUPABASE_PUBLISHABLE_KEY;
  const primary = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url || !key || !primary) return 'Not configured (optional staging database).';
  try {
    const staging = new URL(url), current = new URL(primary);
    if (staging.protocol !== 'https:' || !/^[a-z0-9]+\.supabase\.co$/.test(staging.hostname) ||
        staging.hostname === current.hostname || staging.username || staging.password ||
        staging.pathname !== '/' || staging.search || staging.hash || !key.startsWith('sb_publishable_')) {
      return 'Blocked: configure a separate staging project and its publishable key.';
    }
    const token = await getToken();
    if (!token) return 'No Clerk token available.';
    const db = createClient(staging.origin, key, { accessToken: async () => token });
    const {data,error} = await db.rpc('rv_clerk_pilot_181_subject');
    return !error && data === userId ? 'Passed: staging database accepted this Clerk identity.' : 'Not passed: check staging integration, role claim and diagnostic SQL.';
  } catch { return 'Not passed: staging database check failed.'; }
}

export default async function PilotPage() {
  const {userId, getToken} = await auth();
  if (!userId) return <SignIn routing="hash" signUpUrl="/clerk-pilot/sign-up/" forceRedirectUrl="/clerk-pilot/" />;
  const result = await stagingProbe(userId, getToken);
  return <section style={{background:'white', border:'1px solid #dce4d8',borderRadius:16,padding:24,maxWidth:560,width:'100%'}}>
    <h2>Clerk authentication passed</h2>
    <p>Your session was verified on the server.</p>
    <p><strong>Staging Supabase:</strong> {result}</p>
    <p>Existing RealVolt login remains separate. No account has been linked and no brokerage permissions have been granted.</p>
    <SignOutButton redirectUrl="/clerk-pilot/"><button type="button" style={{background:'#193e32',color:'white',padding:'12px 20px',border:0,borderRadius:8,cursor:'pointer'}}>Sign out of Clerk</button></SignOutButton>
  </section>;
}
