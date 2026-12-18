import { ClerkProvider, SignIn, SignOutButton } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../lib/rv-clerk-pilot-181';
import MarketingLanding from '../../components/rv-marketing/MarketingLanding';
import ProductionFrame from '../clerk-production/production-frame';
import { mainLoginPilotAvailable } from '../../lib/rv-clerk-routing-183b';
import { originalWorkspaceLoginEnabled, clerkMembershipPilotEnabled } from '../../lib/rv-clerk-production-183';
import BrandedLogin from './branded-login';
import { MAIN_LOGIN_PILOT } from '../../lib/rv-clerk-main-login-pilot';
import EnterWorkspace from '../clerk-pilot/open-workspace/enter';

import {selfServiceTestEnabled} from '../../lib/rv-self-service-191';
export const dynamic = 'force-dynamic';
const SUBJECT = 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM';
const ISSUER = 'https://positive-pheasant-9496.clerk.accounts.dev';
const DEST = '/login/';

export default async function MainLogin({searchParams}: {searchParams: Promise<{method?: string | string[]}>}) {
  if (!mainLoginPilotAvailable()) {
    const clerkAvailable = originalWorkspaceLoginEnabled();
    const query = await searchParams;
    // Authenticate in the embedded Clerk form before starting the existing OAuth exchange.
    // The existing email login is a separate recovery route during the pilot.
    if (clerkAvailable && query.method !== 'email') return <ClerkProvider signInUrl="/login/" signInForceRedirectUrl="/login/"><ProductionFrame><BrandedLogin membershipPilot={clerkMembershipPilotEnabled()} selfServiceTest={selfServiceTestEnabled()} /></ProductionFrame></ClerkProvider>;
    return <MarketingLanding loginOnly />;
  }
  if (!MAIN_LOGIN_PILOT || clerkPilotOrigin() !== 'https://realvolt.ca' ||
      process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED !== 'true' ||
      process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true') notFound();
  const { userId, sessionId, sessionClaims } = await auth();
  if (!userId) return <SignIn fallback={<div data-rv-auth-mounting="true" role="status" aria-label="Loading sign-in" style={{height:1,width:1}}/>} routing="hash" signUpUrl="/register/" forceRedirectUrl={DEST} appearance={{variables:{colorPrimary:'#193e32'}}}/>;
  const approved = userId === SUBJECT && !!sessionId && sessionClaims?.iss === ISSUER && sessionClaims?.sub === SUBJECT && sessionClaims?.sid === sessionId && !sessionClaims?.act;
  const recovery = <div style={{display:'flex',gap:16,alignItems:'center',flexWrap:'wrap'}}>
    <SignOutButton redirectUrl={DEST}><button type="button" style={{background:'#193e32',color:'white',border:0,borderRadius:8,padding:'10px 16px'}}>Sign out</button></SignOutButton>
  </div>;
  if (approved) return <EnterWorkspace autoEnter recovery={recovery}/>;
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2 style={{marginTop:0}}>Workspace not available</h2>
    <p>This account is not yet enabled for the new login. Existing accounts can still use the <a href="/?rv_legacy_login=1">original RealVolt login</a>.</p>
    {recovery}
  </section>;
}
