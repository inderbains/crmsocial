import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';
import WorkspaceCheck from './workspace-check';
export const dynamic = 'force-dynamic';
export default function Page() {
  if (clerkPilotOrigin() !== 'https://realvolt.ca' || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true') notFound();
  return <WorkspaceCheck />;
}
