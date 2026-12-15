import {notFound} from 'next/navigation';
import {clerkProductionVerificationOrigin} from '../../../lib/rv-clerk-production-183';
import {stagingConfig} from '../../../lib/rv-clerk-staging-184a';
import FullWorkspace from './workspace-client';
export const dynamic='force-dynamic';
export default function FullWorkspacePage(){
  if(!clerkProductionVerificationOrigin())notFound();
  const config=stagingConfig(process.env);
  if(!config)return <section className="panel"><h2>Workspace pilot disabled</h2><p>No workspace data loaded.</p><a href="/clerk-production/">Return to verification</a></section>;
  return <FullWorkspace url={config.url} publishableKey={config.key}/>;
}
