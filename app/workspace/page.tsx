import RealVoltWorkspace from '../realvolt-workspace';
import {ClerkProvider} from '@clerk/nextjs';
import {originalWorkspaceLoginEnabled,clerkMembershipPilotEnabled} from '../../lib/rv-clerk-production-183';
import WorkspaceClerkLogout from './clerk-logout';
export const dynamic='force-dynamic';

/** Same CRM, transactions, SignVolt and Open House workspace as before. */
export default function WorkspacePage() {
  if(originalWorkspaceLoginEnabled()) return <ClerkProvider signInUrl="/login/" afterSignOutUrl="/"><WorkspaceClerkLogout membershipPilot={clerkMembershipPilotEnabled()}/></ClerkProvider>;
  return <RealVoltWorkspace />;
}
