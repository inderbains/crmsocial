import { ClerkProvider } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import ProductionFrame from './production-frame';
import { clerkProductionVerificationOrigin } from '../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
export default function ProductionVerificationLayout({ children }: { children: React.ReactNode }) {
  if (!clerkProductionVerificationOrigin()) notFound();
  return <ClerkProvider signInUrl="/clerk-production/" signUpUrl="/clerk-production/register/" signInForceRedirectUrl="/clerk-production/" signUpForceRedirectUrl="/clerk-production/" appearance={{variables:{colorPrimary:'#193e32'}}}>
    <ProductionFrame>{children}</ProductionFrame>
  </ClerkProvider>;
}
