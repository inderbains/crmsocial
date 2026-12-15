'use client';
import {usePathname} from 'next/navigation';
import RealVoltLogo from '../../components/rv-brand/RealVoltLogo';
export default function ProductionFrame({children}:{children:React.ReactNode}){
  const path=usePathname();
  if(['/clerk-production/dashboard','/clerk-production/full-workspace'].includes(path?.replace(/\/$/,'')||''))return <>{children}</>;
  return <div role="main" style={{minHeight:'100svh',padding:'32px 16px',boxSizing:'border-box',background:'#f6f7f2',color:'#193e32',display:'grid',justifyItems:'center',alignContent:'center',gap:24}}><a href="/" aria-label="RealVolt home"><RealVoltLogo size="large"/></a><div style={{width:'100%',maxWidth:560,display:'grid',justifyItems:'center',gap:16}}>{children}</div></div>;
}
