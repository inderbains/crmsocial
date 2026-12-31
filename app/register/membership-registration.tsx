'use client';
import {SignUp,SignOutButton,useAuth} from '@clerk/nextjs';
import setupStyles from './invitation-setup-263.module.css';
import SubscriptionPicker190 from './subscription-picker-190';
import ClerkSsoTest from '../clerk-sso/sso-client';
import {OIDC_TEST_SUBJECT} from '../../lib/rv-clerk-oidc-logout';

export type MembershipPlan='agent'|'brokerage';
// Registration-only Clerk appearance. Keep the hosted Clerk fields, validation,
// invitation ticket and redirect behavior intact.
const registrationAppearance={
 variables:{colorPrimary:'#20242b',colorForeground:'#20242b',colorMutedForeground:'#616b78',colorBackground:'#f8faff',colorInput:'#ffffff',colorInputForeground:'#20242b',borderRadius:'12px'},
 elements:{
  rootBox:{width:'100%'},
  cardBox:{width:'100%',maxWidth:'100%',borderRadius:'22px',background:'rgba(250,252,255,.68)',border:'1px solid rgba(255,255,255,.96)',backdropFilter:'blur(24px)',WebkitBackdropFilter:'blur(24px)',boxShadow:'0 20px 56px rgba(52,64,93,.16), inset 0 1px 0 rgba(255,255,255,.95)'},
  card:{background:'transparent',boxShadow:'none'},
  footer:{background:'rgba(255,255,255,.18)'},
  headerTitle:{color:'#20242b'},
  headerSubtitle:{color:'#616b78'},
  formButtonPrimary:{background:'linear-gradient(180deg,#2f343d,#191c23)',color:'#ffffff',minHeight:'50px',borderRadius:'10px'},
  socialButtonsBlockButton:{minHeight:'48px',background:'#ffffff',color:'#20242b',border:'1px solid #ccd2db'},
  formFieldInput:{minHeight:'47px',background:'#ffffff',color:'#20242b',border:'1px solid #ccd2db'},
 }
};
export default function MembershipRegistration({plan,membershipPilot=false,invitation=false,invitationProfile,registrationInvite=false,selfService=false,pilotRegistration=false,interval='month',accountStep=false,initialSeats=10}:{plan:MembershipPlan|null;membershipPilot?:boolean;invitation?:boolean;invitationProfile?:string;registrationInvite?:boolean;selfService?:boolean;pilotRegistration?:boolean;interval?:'month'|'year';accountStep?:boolean;initialSeats?:number}){
 const {isLoaded,isSignedIn,userId}=useAuth();
 if(!isLoaded)return <p role="status">Opening registration…</p>;
 const hasTicket=typeof window!=='undefined'&&new URLSearchParams(window.location.search).has('__clerk_ticket');
 if(invitation&&!invitationProfile)return <section><h2>Invitation incomplete</h2><p>Ask your brokerage to resend your invitation.</p></section>;
 if(invitation&&hasTicket&&isSignedIn)return <section><h2>Another account is signed in</h2><p>Sign out, then reopen the invitation from your email in a private browser window.</p><SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton></section>;
 if(registrationInvite&&hasTicket&&isSignedIn)return <section><h2>Another account is signed in</h2><p>Sign out and reopen the registration email in a private browser window.</p><SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton></section>;
 if(isSignedIn && membershipPilot && userId) return <ClerkSsoTest entryPath="/login/" membershipPilot expectedSubject={userId} membershipPlan={plan||undefined} membershipInterval={interval} selfServiceTest={selfService} invitationProfile={invitationProfile}/>;
 if(isSignedIn){
  return <section style={{width:'100%',background:'rgba(250,252,255,.75)',border:'1px solid #dce2ec',borderRadius:16,padding:24,boxSizing:'border-box'}}>
   <h2>{userId===OIDC_TEST_SUBJECT?'Your RealVolt account is ready':'Your Clerk identity is signed in'}</h2>
   {userId===OIDC_TEST_SUBJECT?<p><a href="/login/">Open your existing workspace</a></p>:<p>Membership activation is not yet available in this restricted test. No brokerage role, subscription or workspace access has been granted.</p>}
   <SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton>
  </section>;
 }
 if(!invitation&&!registrationInvite&&!hasTicket&&!pilotRegistration)return <SubscriptionPicker190 initialPlan={plan} initialInterval={interval} selfService={selfService} accountStep={accountStep} initialSeats={initialSeats}/>;
 if(pilotRegistration&&plan)return <section style={{width:'100%',maxWidth:440,display:'grid',gap:16}}><h1>Create your {plan==='agent'?'Independent Agent':'Brokerage'} account</h1><p>Secure registration · {interval==='year'?'Annual':'Monthly'} billing preference · no charge during this limited test.</p><SignUp routing="hash" signInUrl="/login/" forceRedirectUrl={'/register/?plan='+plan+'&interval='+interval+'&pilot=1'} appearance={registrationAppearance}/><a href={'/register/?plan='+plan+'&interval='+interval}>Back to memberships</a></section>;
 const completingInvitation=Boolean(plan&&(invitation||registrationInvite||hasTicket));
 return <section className={setupStyles.setup}>
  {completingInvitation?<header className={setupStyles.header}>
   <span className={setupStyles.plan}>{invitation?'Brokerage invitation':plan==='brokerage'?'Brokerage membership':'Independent agent membership'}</span>
   <h1>{invitation?'Join your brokerage':'Your workspace is almost ready'}</h1>
   <p>Use the email address that received your invitation.</p>
  </header>:<div className={setupStyles.fallback}>
   <h1>{invitation?'Accept your brokerage invitation':'Create your RealVolt account'}</h1>
   {invitation?<p>Ask your brokerage for the secure invitation to continue.</p>:<>
    <p>Choose your membership type.</p>
    {!registrationInvite&&(['agent','brokerage'] as const).map(option=><a key={option} href={'/register/?plan='+option} aria-current={plan===option?'page':undefined}>{option==='agent'?'Independent agent':'Brokerage — create an office'}</a>)}
    <p>Open the secure registration link sent to your email.</p>
   </>}
  </div>}
  {plan&&(invitation||registrationInvite||hasTicket)&&<SignUp routing="hash" signInUrl="/login/" forceRedirectUrl={invitation?'/register/?plan=agent&invited=1&profile='+encodeURIComponent(invitationProfile!):'/register/?plan='+plan+'&registration=1'} appearance={registrationAppearance}/>}
  {!completingInvitation&&<a className={setupStyles.login} href="/login/">Already have an account? Log in</a>}
 </section>;
}
