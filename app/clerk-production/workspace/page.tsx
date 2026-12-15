import { notFound } from 'next/navigation';
import { clerkProductionVerificationOrigin } from '../../../lib/rv-clerk-production-183';
import { stagingConfig } from '../../../lib/rv-clerk-staging-184a';
import StagingWorkspace from './staging-workspace';
export const dynamic = 'force-dynamic';
export default function StagingWorkspacePage(){
  if(!clerkProductionVerificationOrigin()) notFound();
  if(!stagingConfig(process.env)) return <section><h2>Staging workspace not configured</h2><p>Use a separate dummy-data Supabase project. The live RealVolt database cannot be used by this pilot.</p><a href="/clerk-production/">Return to verification</a></section>;
  return <StagingWorkspace/>;
}
