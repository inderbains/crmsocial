import { SignUp } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { notFound, redirect } from 'next/navigation';
import { clerkProductionVerificationOrigin } from '../../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
export default async function ProductionRegistration() {
  if (!clerkProductionVerificationOrigin()) notFound();
  if ((await auth()).userId) redirect('/clerk-production/');
  return <SignUp routing="hash" signInUrl="/clerk-production/" forceRedirectUrl="/clerk-production/"/>;
}
