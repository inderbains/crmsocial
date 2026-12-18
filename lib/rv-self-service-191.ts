import {clerkMembershipPilotEnabled} from './rv-clerk-production-183';
export function selfServiceTestEnabled():boolean {
 return clerkMembershipPilotEnabled() && process.env.RV_SELF_SERVICE_TEST==='true';
}
