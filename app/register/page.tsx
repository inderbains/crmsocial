import Registration from './registration';
import MembershipRegistration from './membership-registration';
import {originalWorkspaceLoginEnabled,clerkMembershipPilotEnabled} from '../../lib/rv-clerk-production-183';
export const dynamic='force-dynamic';
export default async function RegisterPage({searchParams}:{searchParams:Promise<{plan?:string|string[]}>}){
 if(!originalWorkspaceLoginEnabled())return <Registration/>;
 const {plan}=await searchParams;
 return <MembershipRegistration membershipPilot={clerkMembershipPilotEnabled()} plan={plan==='agent'||plan==='brokerage'?plan:null}/>;
}
