import { SignUp } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { redirect } from 'next/navigation';
export const dynamic = 'force-dynamic';
export default async function PilotSignUp() {
  if ((await auth()).userId) redirect('/clerk-pilot/');
  return <SignUp routing="hash" signInUrl="/clerk-pilot/" forceRedirectUrl="/clerk-pilot/" />;
}
