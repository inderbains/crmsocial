'use client';
import { SignIn, SignOutButton, useAuth } from '@clerk/nextjs';
import ClerkSsoTest from '../clerk-sso/sso-client';
import { OIDC_TEST_SUBJECT } from '../../lib/rv-clerk-oidc-logout';

export default function BrandedLogin({membershipPilot=false,selfServiceTest=false}:{membershipPilot?:boolean;selfServiceTest?:boolean}) {
  const { isLoaded, isSignedIn, userId } = useAuth();
  if (!isLoaded) return <p role="status">Loading secure sign-in…</p>;
  if (isSignedIn) {
    if (!membershipPilot && userId !== OIDC_TEST_SUBJECT) return <section>
      <h2>Workspace access is not yet enabled for this account.</h2>
      <SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton>
    </section>;
    return <ClerkSsoTest entryPath="/login/" membershipPilot={membershipPilot} selfServiceTest={selfServiceTest} expectedSubject={userId||undefined} />;
  }
  return <SignIn routing="hash" forceRedirectUrl="/login/" fallbackRedirectUrl="/login/"
    appearance={{variables:{colorPrimary:'#193e32'},
      elements:{rootBox:{width:'100%',maxWidth:'440px'},cardBox:{width:'100%'},card:{padding:'28px'},headerTitle:{color:'#193e32'},formButtonPrimary:{backgroundColor:'#193e32'}}}}
  />;
}
