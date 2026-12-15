'use client';
import { SignIn, SignOutButton, useAuth } from '@clerk/nextjs';
import ClerkSsoTest from '../clerk-sso/sso-client';
import { OIDC_TEST_SUBJECT } from '../../lib/rv-clerk-oidc-logout';

export default function BrandedLogin() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  if (!isLoaded) return <p role="status">Loading secure sign-in…</p>;
  if (isSignedIn) {
    if (userId !== OIDC_TEST_SUBJECT) return <section>
      <h2>Workspace access is not yet enabled for this account.</h2>
      <SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton>
    </section>;
    return <ClerkSsoTest entryPath="/login/" />;
  }
  return <SignIn routing="hash" forceRedirectUrl="/login/" fallbackRedirectUrl="/login/"
    appearance={{variables:{colorPrimary:'#193e32',colorText:'#193e32',colorBackground:'#ffffff',borderRadius:'0.75rem'},
      elements:{rootBox:{width:'100%',maxWidth:'440px'},cardBox:{width:'100%'},card:{padding:'28px'},headerTitle:{color:'#193e32'},formButtonPrimary:{backgroundColor:'#193e32'}}}}
  />;
}
