'use client';
import {SignUp,SignOutButton,useAuth} from '@clerk/nextjs';
import SubscriptionPicker190 from './subscription-picker-190';
import ClerkSsoTest from '../clerk-sso/sso-client';
import {OIDC_TEST_SUBJECT} from '../../lib/rv-clerk-oidc-logout';

export type MembershipPlan='agent'|'brokerage';
export default function MembershipRegistration({plan,membershipPilot=false,invitation=false,invitationProfile,registrationInvite=false,selfService=false,pilotRegistration=false,interval='month',accountStep=false,initialSeats=10}:{plan:MembershipPlan|null;membershipPilot?:boolean;invitation?:boolean;invitationProfile?:string;registrationInvite?:boolean;selfService?:boolean;pilotRegistration?:boolean;interval?:'month'|'year';accountStep?:boolean;initialSeats?:number}){
 const {isLoaded,isSignedIn,userId}=useAuth();
 if(!isLoaded)return <p role="status">Opening registration…</p>;
 const hasTicket=typeof window!=='undefined'&&new URLSearchParams(window.location.search).has('__clerk_ticket');
 if(invitation&&!invitationProfile)return <section><h2>Invitation incomplete</h2><p>Ask your brokerage to resend your invitation.</p></section>;
 if(invitation&&hasTicket&&isSignedIn)return <section><h2>Another account is signed in</h2><p>Sign out, then reopen the invitation from your email in a private browser window.</p><SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton></section>;
 if(registrationInvite&&hasTicket&&isSignedIn)return <section><h2>Another account is signed in</h2><p>Sign out and reopen the registration email in a private browser window.</p><SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton></section>;
 if(isSignedIn && membershipPilot && userId) return <ClerkSsoTest entryPath="/login/" membershipPilot expectedSubject={userId} membershipPlan={plan||undefined} membershipInterval={interval} selfServiceTest={selfService} invitationProfile={invitationProfile}/>;
 if(isSignedIn){
  return <section style={{width:'100%',background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,boxSizing:'border-box'}}>
   <h2>{userId===OIDC_TEST_SUBJECT?'Your RealVolt account is ready':'Your Clerk identity is signed in'}</h2>
   {userId===OIDC_TEST_SUBJECT?<p><a href="/login/">Open your existing workspace</a></p>:<p>Membership activation is not yet available in this restricted test. No brokerage role, subscription or workspace access has been granted.</p>}
   <SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton>
  </section>;
 }
 if(!invitation&&!registrationInvite&&!hasTicket&&!pilotRegistration)return <SubscriptionPicker190 initialPlan={plan} initialInterval={interval} selfService={selfService} accountStep={accountStep} initialSeats={initialSeats}/>;
 if(pilotRegistration&&plan)return <section style={{width:'100%',maxWidth:440,display:'grid',gap:16}}><h1>Create your {plan==='agent'?'Independent Agent':'Brokerage'} account</h1><p>Secure registration · {interval==='year'?'Annual':'Monthly'} billing preference · no charge during this limited test.</p><SignUp routing="hash" signInUrl="/login/" forceRedirectUrl={'/register/?plan='+plan+'&interval='+interval+'&pilot=1'} appearance={{variables:{colorPrimary:'#193e32'},elements:{rootBox:{width:'100%'},cardBox:{width:'100%'},formButtonPrimary:{backgroundColor:'#193e32'}}}}/><a href={'/register/?plan='+plan+'&interval='+interval}>Back to memberships</a></section>;
 return <section style={{width:'100%',maxWidth:440,display:'grid',gap:16}}>
  <div style={{background:'white',padding:24,border:'1px solid #dce4d8',borderRadius:16}}>
   <h1 style={{marginTop:0}}>{invitation?'Accept your brokerage invitation':'Create your RealVolt account'}</h1>
   {invitation?<p>Set up your secure RealVolt login. Your brokerage and terms will be verified before you join.</p>:<>
   <p>{registrationInvite?'Continue with Google using the same email address, or create a password using the secure invitation. Your membership will be verified after sign-in.':'Choose your membership type.'}</p>
   {!registrationInvite&&(['agent','brokerage'] as const).map(option=><a key={option} href={'/register/?plan='+option} aria-current={plan===option?'page':undefined} style={{display:'block',padding:12,marginTop:8,border:'1px solid #b7cbb4',borderRadius:8,color:'#193e32',background:plan===option?'#e7eddf':'white',textDecoration:'none',fontWeight:600}}>{option==='agent'?'Independent agent':'Brokerage — create an office'}</a>)}
   <p style={{fontSize:13}}>Use the secure registration link sent to your verified email. Selecting a plan does not activate a paid subscription.</p></>}
  </div>
  {plan&&(invitation||registrationInvite||hasTicket)&&<SignUp routing="hash" signInUrl="/login/" forceRedirectUrl={invitation?'/register/?plan=agent&invited=1&profile='+encodeURIComponent(invitationProfile!):'/register/?plan='+plan+'&registration=1'} appearance={{variables:{colorPrimary:'#193e32'},elements:{rootBox:{width:'100%'},cardBox:{width:'100%'},formButtonPrimary:{backgroundColor:'#193e32'}}}}/>}
  <a href="/login/">Already have an account? Log in</a>
 </section>;
}


