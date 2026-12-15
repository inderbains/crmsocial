import { notFound } from 'next/navigation';
import ClerkSsoTest from './sso-client';
import { clerkProductionVerificationOrigin } from '../../lib/rv-clerk-production-183';

export const dynamic = 'force-dynamic';

/** Isolated test only. The existing login and workspace remain unchanged. */
export default function ClerkSsoPage() {
  if (!clerkProductionVerificationOrigin() ||
      process.env.RV_CLERK_ORIGINAL_WORKSPACE_TEST !== 'true' ||
      process.env.RV_CLERK_EXISTING_TEST_DB_ENABLED !== 'true') notFound();
  return <ClerkSsoTest />;
}
