import { notFound } from 'next/navigation';
import { clerkProductionVerificationOrigin } from '../../../lib/rv-clerk-production-183';
import { stagingConfig } from '../../../lib/rv-clerk-staging-184a';
import ClerkCRMWorkspace from './workspace-client';
export const dynamic = 'force-dynamic';
export default function ClerkDashboardPage() {
  if (!clerkProductionVerificationOrigin()) notFound();
  const config=stagingConfig(process.env);
  if (!config) return <section className="panel"><h2>Clerk workspace pilot disabled</h2><p>Use the existing test-database configuration only. No workspace data has been loaded.</p><a href="/clerk-production/">Return to verification</a></section>;
  return <ClerkCRMWorkspace url={config.url} publishableKey={config.key}/>;
}
