import {ClerkProvider} from '@clerk/nextjs';
import RealVoltAuthLayout from '../../components/rv-auth/RealVoltAuthLayout';
import ProductionFrame from '../clerk-production/production-frame';
import {clerkMembershipPilotEnabled} from '../../lib/rv-clerk-production-183';
export const dynamic='force-dynamic';
export default function RegistrationLayout({children}:{children:React.ReactNode}){
 if(clerkMembershipPilotEnabled())return <ClerkProvider signInUrl="/login/" signUpUrl="/register/"><ProductionFrame>{children}</ProductionFrame></ClerkProvider>;
 return <RealVoltAuthLayout>{children}</RealVoltAuthLayout>;
}
