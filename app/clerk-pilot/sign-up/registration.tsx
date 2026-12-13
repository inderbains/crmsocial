import { SignUp } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';

export default async function PilotRegistration() {
  if ((await auth()).userId) redirect('/clerk-pilot/');
  return <SignUp
    routing="path"
    path="/clerk-pilot/sign-up"
    signInUrl="/clerk-pilot/"
    forceRedirectUrl="/clerk-pilot/"
    signInForceRedirectUrl="/clerk-pilot/"
    appearance={{ variables: { colorPrimary: '#193e32' } }}
  />;
}
