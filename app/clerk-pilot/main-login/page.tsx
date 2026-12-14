import { notFound, redirect } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';
import { MAIN_LOGIN_PILOT } from '../../../lib/rv-clerk-main-login-pilot';
export const dynamic = 'force-dynamic';
export default function PreviousLogin() {
  if (!MAIN_LOGIN_PILOT || clerkPilotOrigin() !== 'https://realvolt.ca' || process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED !== 'true' || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true') notFound();
  redirect('/login/');
}
