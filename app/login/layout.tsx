import RealVoltAuthLayout from '../../components/rv-auth/RealVoltAuthLayout';
import { mainLoginPilotAvailable } from '../../lib/rv-clerk-routing-183b';
export const dynamic = 'force-dynamic';
export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return mainLoginPilotAvailable() ? <RealVoltAuthLayout>{children}</RealVoltAuthLayout> : <>{children}</>;
}
