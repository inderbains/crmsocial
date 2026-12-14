import { SignIn, SignOutButton } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';
import { MAIN_LOGIN_PILOT } from '../../../lib/rv-clerk-main-login-pilot';
import EnterWorkspace from '../open-workspace/enter';

export const dynamic = 'force-dynamic';
const SUBJECT = 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM';
const ISSUER = 'https://positive-pheasant-9496.clerk.accounts.dev';
const DEST = '/clerk-pilot/main-login/';

export default async function MainLogin() {
  if (!MAIN_LOGIN_PILOT || clerkPilotOrigin() !== 'https://realvolt.ca' ||
      process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED !== 'true' ||
      process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true') notFound();
  const { userId, sessionId, sessionClaims } = await auth();
  if (!userId) return <>
    <div style={{textAlign:'center'}}><h2 style={{margin:'0 0 8px'}}>Welcome back.</h2><p style={{margin:0}}>Sign in to your RealVolt workspace.</p></div>
    <SignIn routing="hash" signUpUrl="/clerk-pilot/sign-up/" forceRedirectUrl={DEST} appearance={{variables:{colorPrimary:'#193e32'}}}/>
    <a href="/">Back to RealVolt</a>
  </>;
  const approved = userId === SUBJECT && !!sessionId && sessionClaims?.iss === ISSUER && sessionClaims?.sub === SUBJECT && sessionClaims?.sid === sessionId && !sessionClaims?.act;
  const recovery = <div style={{display:'flex',gap:16,alignItems:'center',flexWrap:'wrap'}}>
    <SignOutButton redirectUrl={DEST}><button type="button" style={{background:'#193e32',color:'white',border:0,borderRadius:8,padding:'10px 16px'}}>Sign out of Clerk</button></SignOutButton>
    <a href="/">Back to RealVolt</a>
  </div>;
  if (approved) return <EnterWorkspace autoEnter recovery={recovery}/>;
  return <section style={{background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,width:'100%',boxSizing:'border-box'}}>
    <h2 style={{marginTop:0}}>Workspace not available</h2>
    <p>This account is not linked to the approved dummy workspace. Existing accounts can still use the <a href="/?rv_legacy_login=1">original RealVolt login</a>.</p>
    {recovery}
  </section>;
}
