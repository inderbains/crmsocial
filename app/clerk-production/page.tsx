import { notFound } from 'next/navigation';
import { clerkProductionVerificationOrigin } from '../../lib/rv-clerk-production-183';
import ProductionSession from './production-session';
export const dynamic = 'force-dynamic';
export default function ProductionVerification() {
  if (!clerkProductionVerificationOrigin()) notFound();
  return <ProductionSession />;
}
