import { notFound } from 'next/navigation';
import { clerkProductionVerificationOrigin } from '../../../lib/rv-clerk-production-183';
import { stagingConfig } from '../../../lib/rv-clerk-staging-184a';
import StagingWorkspace from './staging-workspace';
export const dynamic = 'force-dynamic';
export default function StagingWorkspacePage(){
  if(!clerkProductionVerificationOrigin()) notFound();
  if(!stagingConfig(process.env)) return <section><h2>Development workspace not enabled</h2><p>Enable the existing-project test flag only after confirming this database contains test data and has a backup.</p><a href="/clerk-production/">Return to verification</a></section>;
  return <StagingWorkspace/>;
}
