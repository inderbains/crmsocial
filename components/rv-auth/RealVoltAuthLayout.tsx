import { ClerkProvider, ClerkLoaded, ClerkFailed } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import RealVoltLogo from '../rv-brand/RealVoltLogo';
import { clerkPilotOrigin } from '../../lib/rv-clerk-pilot-181';

export const dynamic = 'force-dynamic';
export default function RealVoltAuthLayout({ children }: { children: React.ReactNode }) {
  if (!clerkPilotOrigin()) notFound();
  return <ClerkProvider signInUrl="/login/" signUpUrl="/register/"
    signInForceRedirectUrl="/login/" signUpForceRedirectUrl="/login/"
    appearance={{ variables: { colorPrimary: '#193e32' } }}>
    {/* Do not use the dashboard's globally styled main/header elements here. */}
    <div role="main" style={{
      width: '100%', minHeight: '100svh', margin: 0, padding: '24px 16px',
      boxSizing: 'border-box', background: '#f6f7f2', color: '#193e32',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
    }}>
      <style>{`
        .rv-auth-frame:has([data-rv-auth-mounting]) .rv-auth-heading { visibility: hidden; }
      `}</style>
      <ClerkLoaded>
      <div className="rv-auth-frame" style={{
        margin: 'auto 0', width: '100%', maxWidth: 560, minWidth: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20,
      }}>
        <div className="rv-auth-heading" style={{ width: '100%', textAlign: 'center' }}>
          <a href="/" aria-label="RealVolt home" title="Go to RealVolt homepage" style={{display:'inline-block',marginBottom:12,textDecoration:'none',cursor:'pointer'}}><RealVoltLogo size="large"/></a>
          <p style={{ margin: 0 }}>Development test environment. Approved dummy account only for workspace access.</p>
        </div>
        <div style={{ width: '100%', minWidth: 0, display: 'grid', justifyItems: 'center' }}>
          {children}
        </div>
      </div>
      </ClerkLoaded>
      <ClerkFailed>
        <section role="alert" style={{margin:'auto',maxWidth:400,textAlign:'center',padding:24}}>
          <a href="/" aria-label="RealVolt home" title="Go to RealVolt homepage" style={{display:'inline-block',textDecoration:'none',cursor:'pointer'}}><RealVoltLogo size="large"/></a>
          <h2>Unable to load sign-in</h2>
          <p>Please refresh this page and try again.</p>
        </section>
      </ClerkFailed>
    </div>
  </ClerkProvider>;
}
