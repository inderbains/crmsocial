import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';
import EnterWorkspace from './enter';
export const dynamic = 'force-dynamic';
export default async function OpenWorkspace() {
  if (clerkPilotOrigin() !== 'https://realvolt.ca' || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true' || process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED !== 'true') notFound();
  const {userId,sessionId,sessionClaims} = await auth();
  const approved = userId === 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM' && !!sessionId && sessionClaims?.iss === 'https://positive-pheasant-9496.clerk.accounts.dev' && sessionClaims?.sub === userId && sessionClaims?.sid === sessionId && !sessionClaims?.act;
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',maxWidth:640}}>
    <h2>RealVolt · Workspace test</h2><p>181C.2 — one visible sign-in, temporary dummy-account bridge.</p>
    {approved ? <EnterWorkspace/> : <p>{userId?'BLOCKED — only the approved dummy account may enter.':'Sign in to Clerk first.'}</p>}
    <p>Existing Supabase access policies apply. Do not use this with real client data, payments, or live emails. End the test by signing out of both systems.</p>
    <a href="/clerk-pilot/">Return to Clerk pilot</a>
  </section>;
}
