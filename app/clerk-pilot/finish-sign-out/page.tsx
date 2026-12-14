import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';
import FinishSignOut from './finish';

export const dynamic = 'force-dynamic';
export default async function FinishSignOutPage() {
  // Leave this route available while the underlying pilot is enabled, even if the homepage flag is off.
  if (clerkPilotOrigin() !== 'https://realvolt.ca') notFound();
  const {userId,sessionId,sessionClaims} = await auth();
  const approved = userId === 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM' && !!sessionId &&
    sessionClaims?.iss === 'https://positive-pheasant-9496.clerk.accounts.dev' &&
    sessionClaims?.sub === userId && sessionClaims?.sid === sessionId && !sessionClaims?.act;
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2>Sign out of RealVolt</h2>
    {approved && sessionId ? <FinishSignOut expectedSessionId={sessionId}/> : <p>{userId ? 'A different Clerk account is active. It has not been signed out by this flow.' : 'No active Clerk session detected.'}</p>}
    <a href="/">Return to homepage</a>
  </section>;
}
