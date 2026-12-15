import { notFound } from 'next/navigation';
import ClerkSsoTest from './sso-client';
import { originalWorkspaceLoginEnabled } from '../../lib/rv-clerk-production-183';

export const dynamic = 'force-dynamic';

/** Isolated test only. The existing login and workspace remain unchanged. */
export default function ClerkSsoPage() {
  if (!originalWorkspaceLoginEnabled()) notFound();
  return <ClerkSsoTest />;
}
