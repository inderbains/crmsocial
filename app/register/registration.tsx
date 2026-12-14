import { SignUp } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { notFound, redirect } from 'next/navigation';

import { MAIN_LOGIN_PILOT } from '../../lib/rv-clerk-main-login-pilot';
import { clerkPilotOrigin } from '../../lib/rv-clerk-pilot-181';

export default async function Registration() {
  if (!MAIN_LOGIN_PILOT || clerkPilotOrigin() !== 'https://realvolt.ca' || process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED !== 'true' || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true') notFound();
  if ((await auth()).userId) redirect('/login/');
  return <SignUp
    fallback={<div data-rv-auth-mounting="true" role="status" aria-label="Loading registration" style={{height:1,width:1}}/>}
    routing="path"
    path="/register"
    signInUrl="/login/"
    forceRedirectUrl="/login/"
    signInForceRedirectUrl="/login/"
    appearance={{ variables: { colorPrimary: '#193e32' } }}
  />;
}
