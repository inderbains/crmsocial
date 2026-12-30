import {ClerkProvider} from '@clerk/nextjs';
import RealVoltAuthLayout from '../../components/rv-auth/RealVoltAuthLayout';
import RealVoltLogo from '../../components/rv-brand/RealVoltLogo';
import styles from './registration-frame.module.css';
import {clerkMembershipPilotEnabled} from '../../lib/rv-clerk-production-183';
export const dynamic='force-dynamic';
export default function RegistrationLayout({children}:{children:React.ReactNode}){
 if(clerkMembershipPilotEnabled())return <ClerkProvider signInUrl="/login/" signUpUrl="/register/"><div role="main" className={styles.frame}><a className={styles.home} href="/" aria-label="RealVolt home"><RealVoltLogo size="large"/></a><div className={styles.content}>{children}</div></div></ClerkProvider>;
 return <RealVoltAuthLayout>{children}</RealVoltAuthLayout>;
}

