import { SignIn, SignOutButton } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';
import { clerkProductionVerificationOrigin, PRODUCTION_ISSUER } from '../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
export default async function ProductionVerification() {
  if (!clerkProductionVerificationOrigin()) notFound();
  const {userId,sessionId,sessionClaims} = await auth();
  if (!userId) return <SignIn routing="hash" signUpUrl="/clerk-production/register/" forceRedirectUrl="/clerk-production/"/>;
  const verified = Boolean(sessionId && sessionClaims?.iss === PRODUCTION_ISSUER && sessionClaims?.sub === userId && sessionClaims?.sid === sessionId && !sessionClaims?.act);
  return <section style={{width:'100%',boxSizing:'border-box',padding:24,border:'1px solid #dce4d8',borderRadius:16,background:'white'}}>
    <h2>{verified?'Production identity verified':'Production identity unavailable'}</h2>
    <p>{verified?'Clerk authenticated this session using the production instance. No RealVolt workspace or database access has been granted.':'The session does not match the expected production identity. Sign out and retry.'}</p>
    <SignOutButton redirectUrl="/clerk-production/"><button type="button" style={{background:'#193e32',color:'white',padding:'10px 18px',border:0,borderRadius:8}}>Sign out</button></SignOutButton>
    <p><a href="/?rv_legacy_login=1">Existing workspace login</a></p>
  </section>;
}
