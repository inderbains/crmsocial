import { clerkPilotOrigin } from './rv-clerk-pilot-181';
import { MAIN_LOGIN_PILOT } from './rv-clerk-main-login-pilot';

// Only the existing, explicitly enabled development pilot may open the old login.
export function mainLoginPilotAvailable(): boolean {
  return MAIN_LOGIN_PILOT && clerkPilotOrigin() === 'https://realvolt.ca' &&
    process.env.RV_CLERK_WORKSPACE_BRIDGE_ENABLED === 'true' &&
    process.env.RV_CLERK_LINK_PROBE_ENABLED === 'true';
}

export function isLegacyLoginEntry(path: string): boolean {
  return /^\/(?:login|register|clerk-pilot\/main-login)\/?$/.test(path);
}
