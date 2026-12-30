import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const {templates,newDraft,newAdDraft,paidCreativeTypes,paidTemplateIndex,isAdTemplate,isAdDraft,adCreativeChoices,draftFromProperty}=await import('../lib/designs.ts');
const legacy={_id:'old',template:1,title:'Previously linked organic'};
const existingAd={_id:'old-ad',template:11,title:'Previous explicit ad'};
test('original numeric template IDs are unchanged and six campaign designs use their own layouts',()=>{
 assert.equal(templates[0].name,'The Modern Listing');assert.equal(templates[11].name,'Just Listed Ad');assert.equal(templates[20].name,'Meta Listing Campaign');assert.equal(templates[47].name,'New Year');
 const indices=paidCreativeTypes.map(paidTemplateIndex);
 assert.equal(new Set(indices).size,6);
 for(const type of paidCreativeTypes){const d=newAdDraft(type);assert.ok(paidTemplateIndex(type)>=48);assert.equal(d.purpose,'ad');assert.equal(d.platform,'Meta Ads');assert.deepEqual(d.channels,[]);assert.equal(d.date,'');assert.ok(d.callToAction);assert.doesNotMatch(d.caption,/#/);assert.match(templates[d.template].style,/^paid-/);assert.equal(isAdDraft(d),true);}
 assert.equal(templates.filter((_,i)=>!isAdTemplate(i)).length,45);
});
test('historic drafts remain readable and independently classified, and an attached legacy design is preserved',()=>{
 assert.equal(isAdDraft(legacy),false);assert.equal(isAdDraft(existingAd),true);
 assert.equal(isAdDraft({...legacy,purpose:'ad'}),true);assert.equal(isAdDraft({...existingAd,purpose:'organic'}),false);
 const organic={...newDraft(0),_id:'post'},paid={...newAdDraft('Buyer leads'),_id:'paid'};
 const all=[organic,paid,legacy,existingAd];
 assert.deepEqual(adCreativeChoices(all).map(d=>d._id),['paid','old-ad']);
 assert.deepEqual(adCreativeChoices(all,'old').map(d=>d._id),['paid','old','old-ad']);
});
test('adding listing data preserves the intended workflow and only organic captions receive hashtags',()=>{
 const property={address:'Example address',city:'Surrey',price:'500000',photos:['authorized-photo']};
 const organic=draftFromProperty(newDraft(0),'property',property),paid=draftFromProperty(newAdDraft('Just listed'),'property',property);
 assert.equal(organic.purpose,'organic');assert.match(organic.caption,/#JustListed/);
 assert.equal(paid.purpose,'ad');assert.doesNotMatch(paid.caption,/#/);assert.equal(paid.photoSource,'property');
});
test('workspace navigation, editor and calendar show separate workflows and save private drafts by owner',()=>{
 const w=read('app/realvolt-workspace.tsx');
 assert.match(w,/name:'Organic social',items:\['Overview','Design Studio','Content Calendar','Drafts','Automations'\]/);
 assert.match(w,/name:'Paid advertising',items:\['Meta Ads','Ad Creative Studio','Ad Creative Drafts'\]/);
 assert.match(w,/organicDrafts=drafts.filter\(d=>!isAdDraft\(d\)\),adDrafts=drafts.filter\(isAdDraft\)/);
 assert.match(w,/ContentCalendar drafts=\{organicDrafts\}/);
 assert.match(w,/!isAdTemplate\(i\)&&\(filter/);
 assert.match(w,/isAdTemplate\(i\)===paidEditor/);
 assert.match(w,/!paidEditor&&<><PropertyMarketing172[\s\S]*?<MetaPublish162/);
 assert.match(w,/Save ad creative':'Save post draft/);
 assert.match(w,/update\(\{payload\}\).eq\('id',_id\).eq\('user_id',uid\)/);
 assert.match(w,/insert\(\{user_id:uid,payload\}\)/);
 assert.match(w,/onDesign=\{designAd\} onCreativeStudio=\{\(\)=>navigate\('Ad Creative Studio'\)\}/);
 assert.match(w,/newAdDraft\(type\)/);
 const canvas=read('app/design-canvas.tsx');assert.match(canvas,/if\(style.startsWith\('paid-'\)\)\{drawPaid/);
});
test('campaign manager selects paid artwork only and separates campaign planning from live reporting',()=>{
 const text=read('app/meta-ads.tsx');
 assert.match(text,/adCreativeChoices\(drafts,editing.creative_draft_id\)/);
 assert.match(text,/previously linked design/);
 assert.match(text,/view==='performance'&&<AdsAnalytics171/);assert.match(text,/view==='live'&&<MetaAdsLive169/);
 assert.match(text,/special_ad_category:'HOUSING'/);assert.match(text,/No ad was launched or charged/);
 assert.match(text,/realvolt:social-refresh/);
 // Render the three tab states with inert providers. No API calls or actual ads.
 const module={exports:{}};
 const icon=()=>React.createElement('span');
 let i=0,states=[];
 const req=name=>{
  if(name==='react')return {...React,useState:initial=>[i<states.length?states[i++]:initial,()=>{}],useEffect(){},useCallback:f=>f,useMemo:f=>f()};
  if(name==='lucide-react')return new Proxy({}, {get:()=>icon});
  if(name.endsWith('.module.css'))return new Proxy({}, {get:(_,key)=>key==='__esModule'?false:String(key)});
  if(name==='../lib/supabase')return {getSupabase:()=>null};
  if(name==='../lib/designs')return {templates,newDraft,newAdDraft,isAdDraft,adCreativeChoices,defaultBrand:{name:"Test",website:"example.com",color:"#123456"}};
  if(name==='../lib/marketing')return require('../lib/marketing.ts');
  if(name==='../lib/meta-ad-planner')return require('../lib/meta-ad-planner.ts');
  if(name==='./campaign-builder-258')return {BillingPayments:()=>React.createElement('div',null,'Billing view'),SubmissionHistory:()=>null,CampaignPreview:()=>null,HousingAudience:()=>null,LeadFormChoice:()=>null};
  if(name==='./ads-analytics-171')return {default:()=>React.createElement('div',null,'Analytics view content'),__esModule:true};
  if(name==='./meta-ads-live-169')return {default:()=>React.createElement('div',null,'Live campaigns view content'),__esModule:true};
  return require(name);
 };
 const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(js,{module,exports:module.exports,require:req,Intl,console});
 function render(view){i=0;states=[[],[],[],[],[],null,view,false,'',false];return renderToStaticMarkup(React.createElement(module.exports.default,{userId:'agent',notify:()=>{},onDesign:()=>{},onCreativeStudio:()=>{}}));}
 const plans=render('campaigns');assert.match(plans,/Campaign templates/);assert.match(plans,/Ad Creative Studio/);assert.match(plans,/Saved ad campaigns/);assert.doesNotMatch(plans,/Analytics view content|Live campaigns view content/);
 const perf=render('performance');assert.match(perf,/Analytics view content/);assert.doesNotMatch(perf,/Campaign templates|Live campaigns view content/);
 const live=render('live');assert.match(live,/Live campaigns view content/);assert.doesNotMatch(live,/Campaign templates|Analytics view content/);
});
test('workspace launcher offers a separate Paid Advertising application alongside Social Studio',()=>{
 const home=read('app/workspace-home.tsx'),w=read('app/realvolt-workspace.tsx');
 assert.match(home,/name:'Social Studio',description:'Design organic/);
 assert.match(home,/onAds\?\[\{name:'Paid Advertising'/);
 assert.match(home,/m.name==='Paid Advertising'\?onAds\?\.\(\)/);
 assert.match(w,/onAds=\{\(\)=>navigate\('Meta Ads'\)\}/);
});


test('Phase 1 application cards hide unfinished DDF and Agent Website for both roles',()=>{
 const text=read('app/workspace-home.tsx'),module={exports:{}};
 const icon=()=>React.createElement('span');
 const req=name=>{
  if(name==='react')return {...React,useEffect(){},useState:initial=>[initial,()=>{}]};
  if(name==='lucide-react')return new Proxy({}, {get:()=>icon});
  if(name==='../lib/supabase')return {getSupabase:()=>null};
  if(name==='./personal-dates')return {default:()=>null,__esModule:true};
  return require(name);
 };
 const js=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(js,{module,exports:module.exports,require:req,console});
 const noop=()=>{};
 for(const [admin,independent] of [[true,false],[false,false],[false,true]]){
  const html=renderToStaticMarkup(React.createElement(module.exports.default,{userId:'test',onSocial:noop,onAds:noop,onDdf:noop,onOpenHouses:noop,onMail:noop,onModule:noop,notify:noop,isBrokerageAdmin:admin,independentAgent:independent}));
  assert.doesNotMatch(html,/My DDF &amp; Listings|Agent Website/);
  for(const label of ['Open Houses','Social Studio','Paid Advertising','CRM','Email Centre','SignVolt'])assert.match(html,new RegExp('<h2>'+label+'</h2>'));
  assert.equal(html.includes('<h2>Back Office</h2>'),admin);
  assert.equal(html.includes('<h2>Transactions</h2>'),!independent);
 }
});
