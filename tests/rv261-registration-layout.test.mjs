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
 assert.match(invite,/Continue with Google using the same email address, or create a password/);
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
