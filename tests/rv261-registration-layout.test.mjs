import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {money,validOffer,brokerageTotal,registrationHref} from '../lib/rv-subscription-offers-190.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const offers=[{code:'agent',name:'Independent agent',monthly_cents:1999,annual_cents:19990,annual_free_months:2,trial_days:30},{code:'brokerage',name:'Brokerage',monthly_cents:1999,annual_cents:19990,annual_free_months:2,trial_days:30}];
const style=new Proxy({}, {get:(_,key)=>String(key)});
const icons=new Proxy({}, {get:(_,key)=>()=>React.createElement('span',{'aria-hidden':true,'data-icon':String(key)})});
function render({plan='agent',interval='month',sent=false,ack=true,busy=false,error='',loading=false,failed=false,selfService=false,accountStep=true,initialSeats=10}={}){
 const state=[offers,interval,plan,loading,failed,'person@example.test',ack,busy,sent,error,'Test Member','6045550100','Test Realty','12 Test Street'];
 let cursor=0;const changes=[],requests=[];
 const hooks={useState(initial){const index=cursor++;return [index<state.length?state[index]:initial,value=>changes.push([index,value])]},useEffect(){},useRef:initial=>({current:initial})};
 const exports={};const output=ts.transpileModule(read('app/register/subscription-picker-190.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(output,{exports,require:id=>({
 'react':hooks,'react/jsx-runtime':jsx,'@supabase/supabase-js':{createClient(){throw Error('No live connection in render test')}},
 'lucide-react':icons,'../../lib/rv-subscription-offers-190':{money,validOffer,brokerageTotal,registrationHref},'./subscription-picker-190.module.css':{__esModule:true,default:style}
 })[id],fetch:async(url,init)=>{requests.push({url,...init});return {ok:true,json:async()=>({status:'accepted'})}}});
 const tree=exports.default({initialPlan:plan,initialInterval:interval,selfService,accountStep,initialSeats});
 return {tree,html:renderToStaticMarkup(tree),requests,changes};
}
const find=(node,predicate)=>{if(!node||typeof node!=='object')return; if(Array.isArray(node)){for(const child of node){const found=find(child,predicate);if(found)return found}return}if(predicate(node))return node;return find(node.props?.children,predicate)};
test('first page compares both memberships and navigates to a separate account page',()=>{
 const {html}=render({accountStep:false,initialSeats:21});
 assert.match(html,/Choose your RealVolt plan/);assert.match(html,/class="cards"/);assert.doesNotMatch(html,/<form|Full name/);
 assert.equal((html.match(/\$19\.99/g)||[]).length,2);assert.doesNotMatch(html,/\$29\.99|\$24\.99/);
 assert.match(html,/plan=agent&amp;interval=month&amp;step=account/);
 assert.match(html,/plan=brokerage&amp;interval=month&amp;step=account&amp;seats=21/);
 assert.match(html,/\$419\.79/);
 assert.match(html,/First month free/);assert.match(html,/No card required/);
});
test('account page shows only the chosen plan and verified-email signup',()=>{
 const {html}=render();
 assert.match(html,/Let(?:'|&#x27;)s create your account/);assert.match(html,/Your details/);assert.match(html,/\$19\.99/);
 assert.doesNotMatch(html,/Agents 21–50|Brokerage name|Office address|Choose your RealVolt plan/);
 assert.match(html,/Send secure signup link/);assert.match(html,/continue with Google or create a password for that same email address/);
 assert.match(html,/Change membership/);assert.match(html,/plan=agent&amp;interval=month"/);
});
test('brokerage and yearly selection keep real flat annual pricing and profile fields',()=>{
 const {html}=render({plan:'brokerage',interval:'year',initialSeats:50});
 assert.match(html,/\$9,995\.00/);assert.match(html,/Brokerage name/);assert.match(html,/Office address/);assert.match(html,/Yearly billing preference/);
 const plans=render({accountStep:false,interval:'year'}).html;
 assert.equal((plans.match(/\$199\.90/g)||[]).length,2);
});
test('flat pricing is exact for every billable seat',()=>{
 const offer=offers[1];assert.ok(validOffer(offer));
 for(const n of [1,5,20,21,50,51,150,9999]){
  assert.equal(brokerageTotal(offer,n,'month'),1999*n);assert.equal(brokerageTotal(offer,n,'year'),19990*n);
 }
 assert.throws(()=>brokerageTotal(offer,0,'month'));assert.throws(()=>brokerageTotal(offer,1.5,'month'));
});
test('registration link success stays generic, explains Google and password and allows changing email',()=>{
 const {html}=render({sent:true});
 assert.match(html,/Check your email/);assert.match(html,/If your email is eligible/);
 assert.match(html,/person@example.test/);assert.match(html,/Continue with Google using the same email address, or create a password/);
 assert.match(html,/Use a different email/);assert.doesNotMatch(html,/<form/);
});
test('no selection or pricing failure cannot create an account; errors are visible',()=>{
 assert.doesNotMatch(render({plan:null}).html,/<form/);
 assert.match(render({plan:null}).html,/Choose your RealVolt plan/);
 assert.match(render({plan:null,failed:true}).html,/Membership pricing is temporarily unavailable/);
 assert.match(render({error:'Test error'}).html,/role="alert">Test error/);
});
test('the redesigned form uses the existing verified-email endpoint and respects consent and plan payload',async()=>{
 for(const plan of ['agent','brokerage']){
  const result=render({plan,interval:'year'});const form=find(result.tree,n=>n.type==='form');
  assert.ok(form);await form.props.onSubmit({preventDefault(){}});
  assert.equal(result.requests.length,1);
  assert.equal(result.requests[0].url,'/api/rv-registration/self-service/');
  const body=JSON.parse(result.requests[0].body);
  assert.deepEqual(body,{email:'person@example.test',plan,interval:'year',acknowledged:true,fullName:'Test Member',phone:'6045550100',brokerageName:plan==='brokerage'?'Test Realty':'',officeAddress:plan==='brokerage'?'12 Test Street':''});
 }
 const rejected=render({ack:false});await find(rejected.tree,n=>n.type==='form').props.onSubmit({preventDefault(){}});assert.equal(rejected.requests.length,0);
});
test('layout glass is scoped to registration, with mobile single-column and keyboard focus',()=>{
 const css=read('app/register/subscription-picker-190.module.css'),frame=read('app/register/layout.tsx');
 assert.match(css,/backdrop-filter:blur\(24px\)/);assert.match(css,/\.cards\{grid-template-columns:1fr;gap:16px/);
 assert.match(css,/:focus-visible/);assert.match(frame,/registration-frame.module.css/);
 const route=read('app/register/page.tsx');assert.match(route,/accountStep=\{step==='account'&&\(plan==='agent'\|\|plan==='brokerage'\)\}/);
 const invite=read('app/register/membership-registration.tsx');
 assert.match(invite,/plan&&\(invitation\|\|registrationInvite\|\|hasTicket\)&&<SignUp/);
 assert.match(invite,/Your workspace is almost ready/);
 assert.match(frame,/Choose how to sign in/);
 assert.match(frame,/Continue securely/);
});

test('public marketing and registration share live offers and a flat uncharged launch price',()=>{
 const landing=read('components/rv-marketing/MarketingLanding.tsx');
 assert.match(landing,/rpc\('rv190_public_offers'\)/);
 assert.match(landing,/brokerageTotal\(brokerageOffer,seats,'month'\)/);
 assert.match(landing,/window.location.assign\('\/register\/'\)/);
 assert.doesNotMatch(landing,/\$49\.99|\$69\.99|seats \* 69\.99/);
 const migration=read('supabase/262_flat_launch_pricing.sql');
 assert.match(migration,/monthly_cents=1999/);
 assert.match(migration,/WHERE code IN \('agent','brokerage'\)/);
 assert.doesNotMatch(migration,/UPDATE .*subscription|INSERT INTO .*registration|stripe/i);
});

function renderEnrollment({plan='agent',interval='month',trial=true,invite=null,pilotOffers=null,busy=false}={}){
 const state=[busy,'',false,false,true,plan,'Test Member','Test Office','person@example.test',trial?{interval,offer_cents:interval==='year'?19990:1999}:null,pilotOffers,interval,false,invite,'','',false,null];
 let cursor=0;const hooks={useState(initial){const i=cursor++;return [i<state.length?state[i]:initial,()=>{}]},useEffect(){},useRef:initial=>({current:initial})};
 const exports={};
 const output=ts.transpileModule(read('app/clerk-sso/sso-client.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(output,{exports,require:id=>({'react':hooks,'react/jsx-runtime':jsx,'@supabase/supabase-js':{createClient(){throw Error('No live connection in render test')}},'../brokerage-agreement':{AgreementReader:()=>null,AgreementConsent:()=>null},'../brokerage-agreement.module.css':{__esModule:true,default:style},'../register/invitation-setup-263.module.css':{__esModule:true,default:style},'../../lib/rv-subscription-offers-190':{money,validOffer},'../../lib/rv-onboarding-client-188':{dispatchWelcome(){throw Error('No email sending in render test')}}})[id]});
 const tree=exports.default({entryPath:'/login/callback/',membershipPilot:true,membershipPlan:plan});
 return {html:renderToStaticMarkup(tree),tree};
}
test('final trial activation shows verified identity, actual price, no charge and one deliberate submit button',()=>{
 const {html}=renderEnrollment();
 assert.match(html,/Email verified/);assert.match(html,/person@example.test/);assert.match(html,/Test Member/);
 assert.match(html,/Independent agent/);assert.match(html,/readonly/i);assert.match(html,/First month free/);assert.match(html,/\$0/);assert.match(html,/\$19\.99 CAD \/ month/);
 assert.match(html,/No card required/);assert.match(html,/Access pauses/);assert.match(html,/Activate free trial/);
 assert.equal((html.match(/type="submit"/g)||[]).length,1);assert.doesNotMatch(html,/billing remains separate during this pilot/);
 const annual=renderEnrollment({plan:'brokerage',interval:'year'}).html;
 assert.match(annual,/Brokerage name/);assert.match(annual,/\$199\.90 CAD \/ agent \/ year/);
 assert.match(renderEnrollment({busy:true}).html,/disabled="" type="submit">Activating/);
});
test('trial styling does not change brokerage agreement or legacy enrollment',()=>{
 const old=renderEnrollment({trial:false}).html;
 assert.match(old,/Complete your membership/);assert.match(old,/Create workspace/);assert.doesNotMatch(old,/First month free/);
 const brokerage=renderEnrollment({trial:false,invite:{brokerage_name:'Test Realty',email:'member@example.test'}}).html;
 assert.match(brokerage,/Accept brokerage invitation/);assert.match(brokerage,/Agree and accept invitation/);assert.match(brokerage,/Agreement unavailable/);assert.doesNotMatch(brokerage,/First month free/);
});
function renderInvite({plan='agent',registrationInvite=true,invitation=false,invitationProfile,hasTicket=true,isSignedIn=false}={}){
 const exports={};
 const output=ts.transpileModule(read('app/register/membership-registration.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const SignUp=(props)=>React.createElement('div',{'data-clerk-redirect':props.forceRedirectUrl,'data-clerk-color':props.appearance?.variables?.colorPrimary,'data-clerk-glass':props.appearance?.elements?.cardBox?.backdropFilter},'Clerk secure signup');
 const SignOutButton=({children})=>children;
 vm.runInNewContext(output,{exports,URLSearchParams,window:{location:{search:hasTicket?'?__clerk_ticket=synthetic':''}},require:id=>({
  '@clerk/nextjs':{SignUp,SignOutButton,useAuth:()=>({isLoaded:true,isSignedIn,userId:isSignedIn?'user_test':undefined})},
  'react/jsx-runtime':jsx,'./subscription-picker-190':{__esModule:true,default:()=>React.createElement('div',null,'Plan picker')},
  '../clerk-sso/sso-client':{__esModule:true,default:()=>React.createElement('div',null,'Enrollment bridge')},
  '../../lib/rv-clerk-oidc-logout':{OIDC_TEST_SUBJECT:'user_other'},
  './invitation-setup-263.module.css':{__esModule:true,default:style}
 })[id]});
 return renderToStaticMarkup(exports.default({plan,registrationInvite,invitation,invitationProfile,membershipPilot:true}));
}
test('invitation step has one Clerk signup and preserves separate registration and brokerage destinations',()=>{
 const normal=renderInvite();assert.match(normal,/Independent agent membership/);assert.match(normal,/Your workspace is almost ready/);
 assert.match(normal,/data-clerk-redirect="\/register\/\?plan=agent&amp;registration=1"/);
 assert.equal((normal.match(/Clerk secure signup/g)||[]).length,1);
 assert.doesNotMatch(normal,/__clerk_ticket|synthetic|verified email/i);
 const broker=renderInvite({plan:'brokerage'});assert.match(broker,/plan=brokerage&amp;registration=1/);
 const profile='00000000-0000-0000-0000-000000000001';
 assert.match(renderInvite({invitation:true,registrationInvite:false,invitationProfile:profile}),/invited=1&amp;profile=00000000-0000-0000-0000-000000000001/);
 assert.match(renderInvite({isSignedIn:true}),/Another account is signed in/);
 assert.match(renderInvite({hasTicket:false,isSignedIn:true}),/Enrollment bridge/);
 assert.match(renderInvite({invitation:true,registrationInvite:false,invitationProfile:undefined}),/Invitation incomplete/);
});

test('approved graphite glass theme is scoped to registration and verified trial review',()=>{
 const frame=read('app/register/registration-frame.module.css');
 const inviteCss=read('app/register/invitation-setup-263.module.css');
 const planCss=read('app/register/subscription-picker-190.module.css');
 const production=read('app/clerk-production/production-frame.tsx');
 assert.match(frame,/\.productionFrame:has\(\[data-rv-trial-activation\]\)/);
 assert.match(frame,/\.productionFrame\{[^}]*background:#f6f7f2;color:#193e32/);
 assert.match(production,/className=\{registrationStyles.productionFrame\}/);
 assert.match(inviteCss,/backdrop-filter:blur\(24px\)/);
 assert.match(inviteCss,/color:#20242b/);
 assert.match(planCss,/linear-gradient\(180deg,#2f343d,#191c23\)/);
 const invite=renderInvite();
 assert.match(invite,/data-clerk-color="#20242b"/);
 assert.match(invite,/data-clerk-glass="blur\(24px\)"/);
 assert.match(renderEnrollment().html,/data-rv-trial-activation="true"/);
 assert.doesNotMatch(renderEnrollment({trial:false}).html,/data-rv-trial-activation/);
 assert.doesNotMatch(renderEnrollment({trial:false,invite:{brokerage_name:'Test Realty',email:'member@example.test'}}).html,/data-rv-trial-activation/);
});
