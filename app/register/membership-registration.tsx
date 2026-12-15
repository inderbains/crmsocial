'use client';
import {SignUp,SignOutButton,useAuth} from '@clerk/nextjs';
import ClerkSsoTest from '../clerk-sso/sso-client';
import {OIDC_TEST_SUBJECT} from '../../lib/rv-clerk-oidc-logout';

export type MembershipPlan='agent'|'brokerage';
export default function MembershipRegistration({plan,membershipPilot=false}:{plan:MembershipPlan|null;membershipPilot?:boolean}){
 const {isLoaded,isSignedIn,userId}=useAuth();
 if(!isLoaded)return <p role="status">Opening registration…</p>;
 if(isSignedIn && membershipPilot && userId) return <ClerkSsoTest entryPath="/login/" membershipPilot expectedSubject={userId} membershipPlan={plan||undefined}/>;
 if(isSignedIn){
  return <section style={{width:'100%',background:'white',border:'1px solid #dce4d8',borderRadius:16,padding:24,boxSizing:'border-box'}}>
   <h2>{userId===OIDC_TEST_SUBJECT?'Your RealVolt account is ready':'Your Clerk identity is signed in'}</h2>
   {userId===OIDC_TEST_SUBJECT?<p><a href="/login/">Open your existing workspace</a></p>:<p>Membership activation is not yet available in this restricted test. No brokerage role, subscription or workspace access has been granted.</p>}
   <SignOutButton redirectUrl="/"><button type="button">Sign out</button></SignOutButton>
  </section>;
 }
 return <section style={{width:'100%',maxWidth:440,display:'grid',gap:16}}>
  <div style={{background:'white',padding:24,border:'1px solid #dce4d8',borderRadius:16}}>
   <h1 style={{marginTop:0}}>Create your RealVolt account</h1>
   <p>Choose your membership type.</p>
   {(['agent','brokerage'] as const).map(option=><a key={option} href={'/register/?plan='+option} aria-current={plan===option?'page':undefined} style={{display:'block',padding:12,marginTop:8,border:'1px solid #b7cbb4',borderRadius:8,color:'#193e32',background:plan===option?'#e7eddf':'white',textDecoration:'none',fontWeight:600}}>{option==='agent'?'Independent agent':'Brokerage — create an office'}</a>)}
   <p style={{fontSize:13}}>Registration is invite-only during the current test. Selecting a plan does not grant any role or activate a subscription.</p>
  </div>
  {plan&&<SignUp routing="hash" signInUrl="/login/" forceRedirectUrl={'/register/?plan='+plan} appearance={{variables:{colorPrimary:'#193e32'},elements:{rootBox:{width:'100%'},cardBox:{width:'100%'},formButtonPrimary:{backgroundColor:'#193e32'}}}}/>}
  <a href="/login/">Already have an account? Log in</a>
 </section>;
}
