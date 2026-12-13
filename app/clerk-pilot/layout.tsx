import { ClerkProvider } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../lib/rv-clerk-pilot-181';

export const dynamic = 'force-dynamic';
export default function PilotLayout({ children }: { children: React.ReactNode }) {
  if (!clerkPilotOrigin()) notFound();
  return <ClerkProvider signInUrl="/clerk-pilot/" signUpUrl="/clerk-pilot/sign-up/"
    signInForceRedirectUrl="/clerk-pilot/" signUpForceRedirectUrl="/clerk-pilot/"
    appearance={{ variables: { colorPrimary: '#193e32' } }}>
    {/* Do not use the dashboard's globally styled main/header elements here. */}
    <div role="main" style={{
      width: '100%', minHeight: '100svh', margin: 0, padding: '24px 16px',
      boxSizing: 'border-box', background: '#f6f7f2', color: '#193e32',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
    }}>
      <div style={{
        margin: 'auto 0', width: '100%', maxWidth: 560, minWidth: 0,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20,
      }}>
        <div style={{ width: '100%', textAlign: 'center' }}>
          <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(24px, 4vw, 30px)', color: '#193e32' }}>RealVolt · Clerk pilot</h1>
          <p style={{ margin: 0 }}>Development authentication only. No access to existing client, brokerage or accounting records.</p>
        </div>
        <div style={{ width: '100%', minWidth: 0, display: 'grid', justifyItems: 'center' }}>
          {children}
        </div>
      </div>
    </div>
  </ClerkProvider>;
}
