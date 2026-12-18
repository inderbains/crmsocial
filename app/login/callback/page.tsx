import { notFound } from 'next/navigation';
import ProductionFrame from '../../clerk-production/production-frame';
import ClerkSsoTest from '../../clerk-sso/sso-client';
import { originalWorkspaceLoginEnabled, clerkMembershipPilotEnabled } from '../../../lib/rv-clerk-production-183';
import {selfServiceTestEnabled} from '../../../lib/rv-self-service-191';
export const dynamic = 'force-dynamic';
export default function LoginCallbackPage() {
  if (!originalWorkspaceLoginEnabled()) notFound();
  return <ProductionFrame><ClerkSsoTest entryPath="/login/callback/" membershipPilot={clerkMembershipPilotEnabled()} selfServiceTest={selfServiceTestEnabled()} /></ProductionFrame>;
}
