import RealVoltAuthLayout from '../../components/rv-auth/RealVoltAuthLayout';
import ProductionFrame from '../clerk-production/production-frame';
import { originalWorkspaceLoginEnabled } from '../../lib/rv-clerk-production-183';
export const dynamic = 'force-dynamic';
export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return originalWorkspaceLoginEnabled()
    ? <ProductionFrame>{children}</ProductionFrame>
    : <RealVoltAuthLayout>{children}</RealVoltAuthLayout>;
}
