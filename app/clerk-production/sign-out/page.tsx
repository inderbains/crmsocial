import { notFound } from 'next/navigation';
import { clerkProductionVerificationOrigin,clerkMembershipPilotEnabled } from '../../../lib/rv-clerk-production-183';
import FinishClerkLogout from './finish';
export const dynamic = 'force-dynamic';
export default function ClerkLogoutPage() {
  if (!clerkProductionVerificationOrigin()) notFound();
  return <FinishClerkLogout membershipPilot={clerkMembershipPilotEnabled()} />;
}
