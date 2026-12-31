'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {AgreementReader,AgreementConsent,type AgreementOffer} from '../brokerage-agreement';
import agreementStyles from '../brokerage-agreement.module.css';
import setupStyles from '../register/invitation-setup-263.module.css';
import {validOffer,money,type SubscriptionOffer,type BillingInterval} from '../../lib/rv-subscription-offers-190';
import {dispatchWelcome} from '../../lib/rv-onboarding-client-188';

// 184H: isolated OAuth compatibility test. No service-role token or custom session minting.
const ORIGIN = 'https://realvolt.ca';
const DB = 'https://ilrylxpsbjxeluiuleyk.supabase.co';
const PROVIDER = 'custom:clerk-realvolt';
const UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const SUBJECT = 'user_3NTpWvtWrlJOshHY0DpPqsSGal7';
const EMAIL = 'real2volt@gmail.com';
const MARKER = 'rv-clerk-workspace-pending-v2';
const EXPECTED = 'rv-clerk-membership-subject';
const PLAN = 'rv-clerk-membership-plan';
const INTERVAL = 'rv-clerk-membership-interval';
const INVITE_PROFILE = 'rv-clerk-invitation-profile';
type Plan = 'agent' | 'brokerage';
const CALLBACK = '/login/callback/';
const STORAGE = 'sb-ilrylxpsbjxeluiuleyk-auth-token';
let client: SupabaseClient | null = null;
let enrollmentClient: SupabaseClient | null = null;

function getPilotClient(enrollment=false): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (window.location.origin !== ORIGIN || url !== DB || !key) throw new Error('Test configuration is unavailable.');
  // Keep new membership sessions separate from the original workspace until enrollment succeeds.
  if(enrollment) return enrollmentClient ??= createClient(url,key,{auth:{storage:sessionStorage,storageKey:'rv-clerk-membership-186',flowType:'pkce',persistSession:true,detectSessionInUrl:true,autoRefreshToken:false}});
  // Same storage key as the original workspace, but use PKCE for this OAuth exchange.
  return client ??= createClient(url, key, { auth: {
    storageKey: STORAGE, flowType: 'pkce', persistSession: true,
    detectSessionInUrl: true, autoRefreshToken: true,
  }});
}

export default function ClerkSsoTest({ entryPath = '/clerk-sso/', membershipPilot=false, expectedSubject, membershipPlan, membershipInterval, invitationProfile, selfServiceTest=false }: { entryPath?: '/clerk-sso/' | '/login/' | '/login/?method=clerk' | '/login/callback/'; membershipPilot?:boolean; expectedSubject?:string; membershipPlan?:Plan; membershipInterval?:BillingInterval; invitationProfile?:string; selfServiceTest?:boolean }) {
  const marker = MARKER;
  const autoStart = entryPath === '/login/' || entryPath === '/login/?method=clerk';
  const checked = useRef(false);
  const running = useRef(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('Checking sign-in…');
  const [ready, setReady] = useState(false);
  const [complete, setComplete] = useState(false);
  const [enrolling,setEnrolling]=useState(false);
  const [plan,setPlan]=useState<Plan>(membershipPlan||'agent');
  const [fullName,setFullName]=useState('');
  const [brokerageName,setBrokerageName]=useState('');
  const [approvedEmail,setApprovedEmail]=useState('');
  const [trialDetails,setTrialDetails]=useState<{interval:'month'|'year';offer_cents:number}|null>(null);
  const [pilotOffers,setPilotOffers]=useState<SubscriptionOffer[]|null>(null);
  const [billingInterval,setBillingInterval]=useState<BillingInterval>(membershipInterval||'month');
  const [pilotAck,setPilotAck]=useState(false);
  const [invite,setInvite]=useState<{id:string;brokerage_name:string;email:string;full_name:string;phone?:string;license_number?:string;agent_split:number;monthly_office_fee:number;monthly_software_fee:number;monthly_board_fee:number;fee_gst_rate:number;billing_method:string;start_date:string}|null>(null);
  const [phone,setPhone]=useState(''),[licence,setLicence]=useState(''),[agree,setAgree]=useState(false);
  const [agreement,setAgreement]=useState<AgreementOffer|null>(null);
  const pending=useRef<{db:SupabaseClient;subject:string;uid:string}|null>(null);
  const enrollRunning=useRef(false);

  async function enterEnrollmentWorkspace(db:SupabaseClient,uid:string){
    const {data,error}=await db.auth.getSession();
    if(error||!data.session||data.session.user.id!==uid)throw new Error('Membership session expired. Sign in again.');
    if(localStorage.getItem(STORAGE)!==null)throw new Error('Another workspace session is present. Sign out and start again.');
    const shared=getPilotClient();
    const saved=await shared.auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
    if(saved.error||saved.data.user?.id!==uid){await shared.auth.signOut({scope:'local'});throw new Error('Workspace session could not be established.');}
    const verified=await shared.auth.getUser();
    if(verified.error||verified.data.user?.id!==uid){await shared.auth.signOut({scope:'local'});throw new Error('Workspace identity did not match.');}
    // Do not sign out the isolated client: the same native session is now used by the workspace.
    sessionStorage.removeItem('rv-clerk-membership-186');
    sessionStorage.removeItem(MARKER);sessionStorage.removeItem(EXPECTED);sessionStorage.removeItem(PLAN);sessionStorage.removeItem(INTERVAL);sessionStorage.removeItem(INVITE_PROFILE);
    setComplete(true);window.location.replace('/workspace/');
  }

  async function enroll(event:FormEvent<HTMLFormElement>){
    event.preventDefault();const p=pending.current;if(!p||enrollRunning.current)return;
    enrollRunning.current=true;setBusy(true);setMessage('');
    try{
      if(invite&&(!agree||!agreement))throw new Error('Review and accept the brokerage agreement first.');
      const {data,error}=invite?await p.db.rpc('rv_clerk_accept_invitation_186',{p_profile:invite.id,p_name:fullName.trim(),p_phone:phone,p_licence:licence,p_expected:invite,p_agreement:agreement!.id,p_agreed:agree}):pilotOffers?await p.db.rpc('rv191_pilot_enroll',{p_plan:plan,p_interval:billingInterval,p_name:brokerageName.trim(),p_admin_name:fullName.trim(),p_acknowledged:pilotAck}):await p.db.rpc('rv189_enroll',{p_plan:plan,p_name:brokerageName.trim(),p_admin_name:fullName.trim()});
      if(error||data?.state!=='active'||data?.subject!==p.subject){setAgree(false);throw new Error('Membership could not be activated. If the agreement or terms changed, return to sign-in and review the new version.');}
      if(invite&&agreement)await dispatchWelcome(p.db,agreement.id);
      await enterEnrollmentWorkspace(p.db,p.uid);
    }catch(e){setMessage(e instanceof Error?e.message:'Unable to activate membership.');}
    finally{enrollRunning.current=false;setBusy(false);}
  }

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    async function check() {
      let db: SupabaseClient | null = null;
      let initiated = false;
      let enrollment = false;
      try {
        if (window.location.origin !== ORIGIN) throw new Error('Use the canonical RealVolt website.');
        const q = new URLSearchParams(window.location.search);
        const hash = new URLSearchParams(window.location.hash.slice(1));
        initiated = sessionStorage.getItem(marker) === '1';
        const storedSubject=sessionStorage.getItem(EXPECTED);
        enrollment=membershipPilot && !!storedSubject && storedSubject!==SUBJECT;
        if(storedSubject && storedSubject!==SUBJECT && !membershipPilot && entryPath===CALLBACK)throw new Error('Membership enrollment is not enabled.');
        if (q.has('error') || q.has('error_description') || hash.has('error') || hash.has('error_description')) {
          const raw = q.get('error_code') || hash.get('error_code') || q.get('error') || hash.get('error') || '';
          const code = /^[a-z0-9_]{1,80}$/i.test(raw) ? raw : 'oauth_callback_error';
          throw new Error('Clerk sign-in was not completed by Supabase (' + code + ').');
        }
        if (entryPath === CALLBACK && (!initiated || !q.get('code'))) {
          throw new Error('No matching sign-in request or authorization code was received. Start again from the login page.');
        }
        // A new explicit visit to the login page can restart an abandoned request.
        // Never treat an abandoned marker as proof that a callback completed.
        if (autoStart && initiated && !q.has('code') && !window.location.hash) {
          sessionStorage.removeItem(marker);
          initiated = false;
        }
        if (!initiated) {
          if (q.has('code') || q.has('error') || q.has('error_description') || window.location.hash) {
            window.history.replaceState(null, '', entryPath);
            throw new Error('Unexpected authentication callback. Start again in a fresh Incognito window.');
          }
          if (localStorage.getItem(STORAGE) !== null) throw new Error('An existing workspace session is present. Use a fresh Incognito window.');
          setReady(true);
          setMessage(autoStart ? 'Redirecting to secure sign-in…' : 'Sign in with the approved account.');
          return;
        }
        if (!q.get('code')) throw new Error('No authorization code returned. Start again from the login page.');
        db = getPilotClient(enrollment);
        // Supabase's initialization handles the PKCE code exchange before getSession resolves.
        const sessionResult = await db.auth.getSession();
        if (sessionResult.error || !sessionResult.data.session) throw new Error('Supabase did not establish a session. Check the OAuth provider and callback settings.');
        const {data,error} = await db.auth.getUser();
        const user = data.user;
        if(enrollment){
          if(error||!user||!user.email_confirmed_at||!storedSubject||!/^user_[A-Za-z0-9]+$/.test(storedSubject))throw new Error('Verified membership identity required.');
          const status=await db.rpc('rv_clerk_membership_status_186');
          if(status.error||status.data?.subject!==storedSubject||!['active','new','invited'].includes(status.data?.state))throw new Error('This membership requires review before workspace access.');
          const requestedInvite=sessionStorage.getItem(INVITE_PROFILE);
          if(requestedInvite&&(status.data.state!=='invited'||status.data.terms?.id!==requestedInvite))throw new Error('This account does not match the pending brokerage invitation. Sign in with the exact invited email.');
          if(status.data.state==='active'){await enterEnrollmentWorkspace(db,user.id);return;}
          pending.current={db,subject:storedSubject,uid:user.id};
          if(status.data.state==='invited'){
            const terms=status.data.terms;
            if(!terms||typeof terms.id!=='string'||terms.email?.toLowerCase()!==user.email?.toLowerCase())throw new Error('Invitation identity did not match.');
            const offer=await db.rpc('rv_agreement_invite_187',{p_profile:terms.id});
            if(offer.error||!offer.data||offer.data.profile_id!==terms.id||typeof offer.data.document_text!=='string'||offer.data.acceptance)throw new Error('The brokerage agreement is unavailable. Ask your brokerage to publish the current agreement before you accept.');
            setAgreement(offer.data as AgreementOffer);setAgree(false);
            setInvite(terms);setFullName(terms.full_name||'');setPhone(terms.phone||'');setLicence(terms.license_number||'');
          }
          if(status.data.state==='new'){
            const admission=await db.rpc('rv189_registration_status');
            if(!admission.error&&admission.data?.state==='approved'){
              if(admission.data.subject!==storedSubject||!['agent','brokerage'].includes(admission.data.plan)||admission.data.email!==user.email?.toLowerCase())throw new Error('Approved membership identity did not match.');
              // Existing secure invitation approval still takes precedence.
              setPlan(admission.data.plan as Plan);setApprovedEmail(admission.data.email);
              if(admission.data.trial&&admission.data.profile){setTrialDetails(admission.data.trial);setFullName(admission.data.profile.full_name||'');setBrokerageName(admission.data.profile.brokerage_name||'');}
            }else if(selfServiceTest&&!admission.error&&admission.data?.state==='approval_required'&&admission.data.subject===storedSubject){
              const pilot=await db.rpc('rv191_pilot_status');
              const offers=Array.isArray(pilot.data?.offers)?pilot.data.offers.filter(validOffer) as SubscriptionOffer[]:[];
              if(pilot.error||pilot.data?.state!=='pilot'||pilot.data.subject!==storedSubject||pilot.data.email!==user.email?.toLowerCase()||!offers.length)throw new Error('No-charge registration test is not currently available. Your payment card has not been charged.');
              const chosen=sessionStorage.getItem(PLAN);
              setPilotOffers(offers);setPlan(offers.some(o=>o.code===chosen)?chosen as Plan:offers[0].code);
              setBillingInterval(sessionStorage.getItem(INTERVAL)==='year'?'year':'month');setApprovedEmail(pilot.data.email);
            }else throw new Error('New membership registration is unavailable. If invited, use the original email invitation.');
          }
          window.history.replaceState(null,'',entryPath);
          setEnrolling(true);setMessage('');return;
        }
        if(sessionStorage.getItem(INVITE_PROFILE))throw new Error('The brokerage invitation is for a different account.');
        const identity = user?.identities?.find(i => i.provider === PROVIDER &&
          (i.identity_data?.sub === SUBJECT || i.id === SUBJECT));
        if (error || !user || user.id !== UID || user.email?.toLowerCase() !== EMAIL || !user.email_confirmed_at || !identity) {
          throw new Error('The existing approved account or Clerk identity did not match. The workspace will not open.');
        }
        sessionStorage.removeItem(marker);
        window.history.replaceState(null, '', entryPath);
        setComplete(true);
        setMessage('Opening your existing RealVolt workspace…');
        // A verified matching Supabase session already exists. No extra pilot dashboard.
        window.location.replace('/workspace/');
      } catch (e) {
        if (initiated) {
          try { await db?.auth.signOut({scope:'local'}); } catch { /* Do not expose credentials. */ }
        }
        try { sessionStorage.removeItem(marker);sessionStorage.removeItem(EXPECTED);sessionStorage.removeItem(PLAN);sessionStorage.removeItem(INTERVAL);sessionStorage.removeItem(INVITE_PROFILE); } catch { /* Storage unavailable. */ }
        window.history.replaceState(null, '', entryPath);
        setMessage(e instanceof Error ? e.message : 'Sign-in failed.');
      } finally { setBusy(false); }
    }
    void check();
  }, [entryPath, marker, autoStart]);

  async function start() {
    if (!ready || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      if (localStorage.getItem(STORAGE) !== null) throw new Error('An existing workspace session is present. Use a fresh Incognito window.');
      const enrollment=membershipPilot && !!expectedSubject && expectedSubject!==SUBJECT;
      if(enrollment&&!/^user_[A-Za-z0-9]+$/.test(expectedSubject!))throw new Error('Invalid membership identity.');
      const db = getPilotClient(enrollment);
      const existing = await db.auth.getSession();
      if(existing.error)throw new Error('Could not confirm a clean browser session.');
      if(existing.data.session){if(!enrollment)throw new Error('Could not confirm a clean browser session.');const out=await db.auth.signOut({scope:'local'});if(out.error)throw new Error('Could not close an abandoned membership session.');}
      if(invitationProfile){if(!enrollment)throw new Error('Sign in with the invited agent account, not your existing administrator account.');sessionStorage.setItem(INVITE_PROFILE,invitationProfile);}
      else sessionStorage.removeItem(INVITE_PROFILE);
      sessionStorage.setItem(marker, '1');
      if(enrollment){sessionStorage.setItem(EXPECTED,expectedSubject!);if(membershipPlan)sessionStorage.setItem(PLAN,membershipPlan);else sessionStorage.removeItem(PLAN);if(membershipInterval)sessionStorage.setItem(INTERVAL,membershipInterval);else sessionStorage.removeItem(INTERVAL);}
      else {sessionStorage.removeItem(EXPECTED);sessionStorage.removeItem(PLAN);sessionStorage.removeItem(INTERVAL);}
      const {data,error} = await db.auth.signInWithOAuth({
        provider: PROVIDER as Parameters<SupabaseClient['auth']['signInWithOAuth']>[0]['provider'],
        options: {redirectTo: `${ORIGIN}${CALLBACK}`, scopes:'openid profile email', skipBrowserRedirect:true},
      });
      if (error || !data.url) throw new Error('Could not start the configured Clerk OAuth provider.');
      const redirect = new URL(data.url);
      if (redirect.origin !== DB || redirect.pathname !== '/auth/v1/authorize') throw new Error('Unexpected authorization URL.');
      window.location.assign(redirect.href);
    } catch (e) {
      try { sessionStorage.removeItem(marker); } catch { /* Storage unavailable. */ }
      setReady(false);
      setMessage(e instanceof Error ? e.message : 'Could not start sign-in.');
      setBusy(false);
      running.current = false;
    }
  }

  // Visiting the canonical login is the sign-in request.
  // Start the existing OAuth flow immediately, without a second login form.
  useEffect(() => {
    if (autoStart && ready && !complete && !running.current) void start();
    // Run once when the initial browser/session check completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, ready, complete]);

  const trialActivation=!!trialDetails&&!invite&&!pilotOffers;
  if(enrolling&&!complete)return <form onSubmit={enroll} data-rv-trial-activation={trialActivation?true:undefined} className={trialActivation?agreementStyles.form+' '+setupStyles.activation:agreementStyles.form}>
    {trialActivation?<header className={setupStyles.activationHeader}><span className={setupStyles.verified}>✓ Email verified</span><h1>You're ready to get started</h1><p>Review your details and activate your free month.</p></header>:<h1>{invite?'Accept brokerage invitation':'Complete your membership'}</h1>}
    {invite?<><p>You've been invited to {invite.brokerage_name}.</p><label>Verified email<input readOnly value={invite.email}/></label></>:<><label>Verified email<input readOnly value={approvedEmail}/></label>{pilotOffers?<><label>Membership type<select value={plan} onChange={e=>{setPlan(e.target.value==='brokerage'?'brokerage':'agent');setPilotAck(false)}}>{pilotOffers.map(o=><option key={o.code} value={o.code}>{o.code==='agent'?'Independent agent':'Brokerage'}</option>)}</select></label><label>Future billing preference<select value={billingInterval} onChange={e=>{setBillingInterval(e.target.value==='year'?'year':'month');setPilotAck(false)}}><option value="month">Monthly</option><option value="year">Yearly</option></select></label>{pilotOffers.filter(o=>o.code===plan).map(o=><p key={o.code}>Future price preference: {money(billingInterval==='year'?o.annual_cents:o.monthly_cents)} CAD per {o.code==='brokerage'?'agent / ':''}{billingInterval}. No subscription starts today.</p>)}</>:<label>Approved membership<input readOnly value={plan==='brokerage'?'Brokerage':'Independent agent'}/></label>}</>}
    <label>{invite?'Full name for electronic acceptance':'Full name'}<input required maxLength={150} value={fullName} onChange={e=>{setFullName(e.target.value);setAgree(false)}}/></label>
    {!invite&&plan==='brokerage'&&<label>Brokerage name<input required maxLength={100} value={brokerageName} onChange={e=>setBrokerageName(e.target.value)}/></label>}
    {invite&&<>
      <label>Phone<input value={phone} onChange={e=>setPhone(e.target.value)} maxLength={100}/></label>
      <label>Licence number<input value={licence} onChange={e=>setLicence(e.target.value)} maxLength={100}/></label>
      {agreement?<><AgreementReader offer={agreement}/><AgreementConsent checked={agree} onChange={setAgree} disabled={busy}/></>:<p role="alert">Agreement unavailable. Ask your brokerage to publish one.</p>}
    </>}
    {trialActivation&&trialDetails?<section className={setupStyles.trialSummary} aria-label="Free trial details">
      <div className={setupStyles.trialTop}><div><strong>First month free</strong><small>Starts when you activate your workspace</small></div><strong className={setupStyles.freePrice}>$0 <small>CAD today</small></strong></div>
      <div className={setupStyles.trialTerms}><span>Future billing preference</span><strong>{money(trialDetails.offer_cents)} CAD / {plan==='brokerage'?'agent / ':''}{trialDetails.interval==='year'?'year':'month'}</strong></div>
      <p>No card required. No recurring payment is authorized. Access pauses after your one-calendar-month trial unless renewed.</p>
    </section>:trialDetails&&<p>Your one-calendar-month free trial starts when this workspace is activated. Future billing preference: {money(trialDetails.offer_cents)} CAD per {plan==='brokerage'?'agent / ':''}{trialDetails.interval==='year'?'year':'month'}. No card or recurring payment is authorized. Access pauses when the trial ends unless renewed.</p>}
    {!trialActivation&&<p>{invite?'No payment is collected by this step.':pilotOffers?'Your test workspace is complimentary. No card, recurring billing or automatic conversion to a paid plan is authorized.':'Your approved membership will create a private workspace. No payment is collected and billing remains separate during this pilot.'}</p>}{pilotOffers&&<label><input type="checkbox" checked={pilotAck} onChange={e=>setPilotAck(e.target.checked)}/> I understand this is a no-charge registration test, not a paid subscription.</label>}
    <button disabled={busy||!!invite&&(!agree||!agreement)||!!pilotOffers&&!pilotAck} type="submit">{busy?'Activating…':invite?'Agree and accept invitation':trialDetails?'Activate free trial':'Create workspace'}</button>
    {message&&<><p role="alert">{message}</p><a href="/login/">Return to sign-in to review the latest agreement</a></>}
  </form>;
  // Only a quiet, consistent transition is visible during the secure exchange.
  if (busy || complete || (autoStart && ready)) return <p role="status" aria-live="polite" style={{margin:0,color:'#193e32'}}>Opening your workspace…</p>;
  return <main style={{width:'100%',maxWidth:440, padding:24, boxSizing:'border-box', color:'#193e32'}}>
    <h1>RealVolt sign-in</h1>
    <p role="status">{message}</p>
    {!autoStart && ready && !complete && <button disabled={busy} onClick={start}>Sign in</button>}
    {!busy && !complete && <p><a href="/login/">Try sign-in again</a></p>}
    {!busy && !complete && <p><a href="/login/?method=email">Account recovery / existing email login</a></p>}
  </main>;
}


