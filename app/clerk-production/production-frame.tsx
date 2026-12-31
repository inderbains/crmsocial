'use client';
import {usePathname} from 'next/navigation';
import RealVoltLogo from '../../components/rv-brand/RealVoltLogo';
import registrationStyles from '../register/registration-frame.module.css';
export default function ProductionFrame({children}:{children:React.ReactNode}){
  const path=usePathname();
  if(['/clerk-production/dashboard','/clerk-production/full-workspace'].includes(path?.replace(/\/$/,'')||''))return <>{children}</>;
  return <div role="main" className={registrationStyles.productionFrame}><a href="/" aria-label="RealVolt home"><RealVoltLogo size="large"/></a><div style={{width:'100%',maxWidth:560,display:'grid',justifyItems:'center',gap:16}}>{children}</div></div>;
}

