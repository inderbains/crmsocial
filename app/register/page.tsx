import Registration from './registration';
import MembershipRegistration from './membership-registration';
import {clerkMembershipPilotEnabled} from '../../lib/rv-clerk-production-183';
export const dynamic='force-dynamic';
export default async function RegisterPage({searchParams}:{searchParams:Promise<{plan?:string|string[];invited?:string|string[];profile?:string|string[];registration?:string|string[]}>}){
 if(!clerkMembershipPilotEnabled())return <Registration/>;
 const {plan,invited,profile,registration}=await searchParams;
 const invitation=invited==='1';
 const invitationProfile=invitation&&typeof profile==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profile)?profile:undefined;
 return <MembershipRegistration membershipPilot={clerkMembershipPilotEnabled()} invitation={invitation} invitationProfile={invitationProfile} registrationInvite={registration==='1'&&!invitation} plan={invitation?'agent':plan==='agent'||plan==='brokerage'?plan:null}/>;
}
