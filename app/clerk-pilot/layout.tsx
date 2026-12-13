import { ClerkProvider } from '@clerk/nextjs';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../lib/rv-clerk-pilot-181';

export const dynamic = 'force-dynamic';
export default function PilotLayout({ children }: { children: React.ReactNode }) {
  if (!clerkPilotOrigin()) notFound();
  return <ClerkProvider signInUrl="/clerk-pilot/" signUpUrl="/clerk-pilot/sign-up/"
    signInForceRedirectUrl="/clerk-pilot/" signUpForceRedirectUrl="/clerk-pilot/">
    <main style={{ minHeight:'100vh', background:'#f6f7f2', color:'#193e32', padding:'36px 16px', display:'grid', justifyItems:'center', alignContent:'start', gap:20 }}>
      <header style={{maxWidth:560,textAlign:'center'}}><h1>RealVolt · Clerk pilot</h1>
      <p>Development authentication only. No access to existing client, brokerage or accounting records.</p></header>
      {children}
    </main>
  </ClerkProvider>;
}
