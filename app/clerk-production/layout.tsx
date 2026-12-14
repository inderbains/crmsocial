import { ClerkProvider } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import RealVoltLogo from '../../components/rv-brand/RealVoltLogo';
import { clerkProductionVerificationOrigin } from '../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
export default function ProductionVerificationLayout({ children }: { children: React.ReactNode }) {
  if (!clerkProductionVerificationOrigin()) notFound();
  return <ClerkProvider signInUrl="/clerk-production/" signUpUrl="/clerk-production/register/" signInForceRedirectUrl="/clerk-production/" signUpForceRedirectUrl="/clerk-production/" appearance={{variables:{colorPrimary:'#193e32'}}}>
    <div role="main" style={{minHeight:'100svh',padding:'32px 16px',boxSizing:'border-box',background:'#f6f7f2',color:'#193e32',display:'grid',justifyItems:'center',alignContent:'center',gap:24}}>
      <a href="/" aria-label="RealVolt home"><RealVoltLogo size="large"/></a>
      <div style={{width:'100%',maxWidth:560,display:'grid',justifyItems:'center',gap:16}}>{children}</div>
    </div>
  </ClerkProvider>;
}
