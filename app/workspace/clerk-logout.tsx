'use client';
import {useCallback} from 'react';
import {useAuth,useClerk} from '@clerk/nextjs';
import RealVoltWorkspace from '../realvolt-workspace';
import {clerkLogoutAction, OIDC_LOGOUT_PENDING, OIDC_LOGOUT_SUBJECT, OIDC_TEST_SUBJECT} from '../../lib/rv-clerk-oidc-logout';

export default function WorkspaceClerkLogout({membershipPilot=false}:{membershipPilot?:boolean}={}) {
  const clerk=useClerk();
  const {isLoaded}=useAuth();
  const finish=useCallback(async(expectedSubject=OIDC_TEST_SUBJECT):Promise<boolean>=>{
    if(!isLoaded || !clerk.loaded) return false;
    // Read the current browser session at click time, not an earlier render.
    const session=clerk.session;
    const action=clerkLogoutAction(clerk.user?.id,session?.id,membershipPilot?expectedSubject:OIDC_TEST_SUBJECT);
    if(action==='mismatch') return false;
    try {
      if(action==='end-session' && session) {
        await clerk.signOut({sessionId:session.id,redirectUrl:'/'});
      }
      try {
        sessionStorage.removeItem(OIDC_LOGOUT_PENDING);sessionStorage.removeItem(OIDC_LOGOUT_SUBJECT);
        sessionStorage.removeItem('rv-clerk-workspace-pending-v2');
      } catch { /* Navigation hints only. */ }
      window.location.replace('/');
      return true;
    } catch { return false; }
  },[clerk,isLoaded,membershipPilot]);
  return <RealVoltWorkspace finishClerkLogout={finish} membershipPilot={membershipPilot}/>;
}
