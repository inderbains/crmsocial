import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import * as jsx from 'react/jsx-runtime';
import {renderToStaticMarkup} from 'react-dom/server';
import {money,validOffer} from '../lib/rv-subscription-offers-190.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const offers=[{code:'agent',name:'Independent agent',monthly_cents:4999,annual_cents:49990,annual_free_months:2,trial_days:30},{code:'brokerage',name:'Brokerage',monthly_cents:6999,annual_cents:69990,annual_free_months:2,trial_days:30}];
const style=new Proxy({}, {get:(_,key)=>String(key)});
const icons=new Proxy({}, {get:(_,key)=>()=>React.createElement('span',{'aria-hidden':true,'data-icon':String(key)})});
function render({plan='agent',interval='month',sent=false,ack=true,busy=false,error='',loading=false,failed=false,selfService=false}={}){
 const state=[offers,interval,plan,loading,failed,'person@example.test',ack,busy,sent,error,'Test Member','6045550100','Test Realty','12 Test Street'];
 let cursor=0;const changes=[],requests=[];
 const hooks={useState(initial){const index=cursor++;return [index<state.length?state[index]:initial,value=>changes.push([index,value])]},useEffect(){},useRef:initial=>({current:initial})};
 const exports={};const output=ts.transpileModule(read('app/register/subscription-picker-190.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(output,{exports,require:id=>({
 'react':hooks,'react/jsx-runtime':jsx,'@supabase/supabase-js':{createClient(){throw Error('No live connection in render test')}},
 'lucide-react':icons,'../../lib/rv-subscription-offers-190':{money,validOffer},'./subscription-picker-190.module.css':{default:style}
 })[id],fetch:async(url,init)=>{requests.push({url,...init});return {ok:true,json:async()=>({status:'accepted'})}}});
 const tree=exports.default({initialPlan:plan,initialInterval:interval,selfService});
 return {tree,html:renderToStaticMarkup(tree),requests,changes};
}
const find=(node,predicate)=>{if(!node||typeof node!=='object')return; if(Array.isArray(node)){for(const child of node){const found=find(child,predicate);if(found)return found}return}if(predicate(node))return node;return find(node.props?.children,predicate)};
test('independent-agent signup renders separate plan and details panels with live offer amounts',()=>{
 const {html}=render();
 assert.match(html,/Choose your membership/);assert.match(html,/Create your account/);
 assert.match(html,/\$49\.99/);assert.match(html,/\$69\.99/);
 assert.match(html,/Send secure signup link/);assert.match(html,/continue with Google or create a password for that same email address/);
 assert.match(html,/First month free/);assert.match(html,/No card required/);
 assert.doesNotMatch(html,/Brokerage name|Office address|Limited early-access registration/);
});
test('brokerage and yearly selection keep real annual pricing, profile fields and billing preference',()=>{
 const {html}=render({plan:'brokerage',interval:'year'});
 assert.match(html,/\$499\.90/);assert.match(html,/\$699\.90/);
 assert.match(html,/Brokerage name/);assert.match(html,/Office address/);assert.match(html,/Yearly billing preference/);
});
test('registration link success stays generic, explains Google and password and allows changing email',()=>{
 const {html}=render({sent:true});
 assert.match(html,/Check your email/);assert.match(html,/If your email is eligible/);
 assert.match(html,/person@example.test/);assert.match(html,/Continue with Google using the same email address, or create a password/);
 assert.match(html,/Use a different email/);assert.doesNotMatch(html,/<form/);
});
test('no selection or pricing failure cannot create an account; errors are visible',()=>{
 assert.doesNotMatch(render({plan:null}).html,/<form/);
 assert.match(render({plan:null}).html,/Select a membership to continue/);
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
 assert.match(css,/backdrop-filter:blur\(24px\)/);assert.match(css,/@media\(max-width:760px\)\{[^}]+\}\.layout\{grid-template-columns:1fr/);
 assert.match(css,/:focus-visible/);assert.match(frame,/registration-frame.module.css/);
 const invite=read('app/register/membership-registration.tsx');
 assert.match(invite,/plan&&\(invitation\|\|registrationInvite\|\|hasTicket\)&&<SignUp/);
 assert.match(invite,/Continue with Google using the same email address, or create a password/);
});
