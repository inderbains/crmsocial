import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const mod={exports:{}};
vm.runInNewContext(ts.transpileModule(read('lib/rv252-onboarding.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:mod,exports:mod.exports});
const {initialProgress,setupComplete,shouldShowGettingStarted}=mod.exports;
const now=Date.parse('2026-12-30T02:30:00Z')+1000;
test('completion is persistent, even if a previously completed step becomes incomplete',()=>{
 assert.equal(setupComplete(initialProgress,[{done:true},{done:false}]),false);
 assert.equal(setupComplete(initialProgress,[{done:true},{done:true}]),true);
 const progress={...initialProgress,completed_at:new Date(now).toISOString()};
 assert.equal(setupComplete(progress,[{done:false}]),true);
});
test('welcome and support are native dialogs, not inline dashboard panels; Help Desk is in footer',()=>{
 const g=read('app/launch-experience-250.tsx'),h=read('app/workspace-home.tsx'),w=read('app/realvolt-workspace.tsx');
 assert.match(g,/<dialog ref=\{setupDialog\}/);assert.match(g,/Remind me later/);
 assert.match(g,/const popupOpen=shouldShowGettingStarted/);
 assert.match(g,/saveProgress\(\{completed_at:/);
 assert.match(g,/loaded&&!complete&&<button[^\n]*>Getting Started/);
 assert.match(g,/<dialog ref=\{supportDialog\}/);
 assert.match(g,/<RealVoltFooter variant="workspace" workspaceActions=/);
 assert.match(g,/onClick=\{\(\)=>setSupportOpen\(true\)\}>Help Desk/);
 assert.match(w,/<div className="rv-workspace-footer-slot no-print"><LaunchExperience/);
 assert.doesNotMatch(w,/launchExperience=\{<LaunchExperience/);
 assert.match(w,/<ProfileCompletion key=\{user.id\}/);
 assert.match(g,/defaultToNull:false/);
 const migration=read('supabase/252_onboarding_popup.sql');
 assert.match(migration,/ADD COLUMN IF NOT EXISTS remind_after timestamptz/);
 assert.match(migration,/ADD COLUMN IF NOT EXISTS completed_at timestamptz/);
 assert.doesNotMatch(migration,/DROP|DELETE|UPDATE |GRANT |DISABLE ROW/i);
});
test('home owns a single stable DOM subtree; Back Office is separate',()=>{
 const h=read('app/workspace-home.tsx'),w=read('app/realvolt-workspace.tsx'),b=read('app/back-office-dashboard.tsx');
 assert.match(h,/return <div data-rv-workspace-home="">/);
 assert.equal((w.match(/<WorkspaceHome /g)||[]).length,1);
 assert.match(w,/page==='My workspace'&&<WorkspaceHome key=\{user.id\}/);
 assert.match(w,/page==='Back Office'&&isBrokerageAdmin[^\n]*<BackOffice /);
 assert.doesNotMatch(b,/<PersonalDates|<WorkspaceHome/);
 assert.equal((read('app/personal-dates.tsx').match(/<section className=\{styles.personalCard\}/g)||[]).length,1);
});
test('office subscriptions use unique instance topics and safely release both channels',async()=>{
 const src=read('app/back-office-dashboard.tsx');
 const start=src.indexOf(' useEffect(()=>{\n  if(!brokerageId||!sessionUserId)return;');
 const end=src.indexOf(' },[db,sessionUserId,brokerageId,load]);',start)+' },[db,sessionUserId,brokerageId,load]);'.length;
 assert.ok(start>=0&&end>start);
 const compiled=ts.transpileModule(src.slice(start,end),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
 let seq=0,loads=0,cleanup,failSecond=false;
 const channels=new Map(),removed=[];
 const db={channel(topic){
  if(channels.has(topic))return channels.get(topic);
  const c={topic,active:false,on(kind,filter,fn){if(c.active||failSecond&&topic.includes('office-deals'))throw Error('already subscribed');c.callback=fn;c.filter=filter;return c},subscribe(){c.active=true;return c}};
  channels.set(topic,c);return c;
 },removeChannel(channel){removed.push(channel.topic);return Promise.resolve('ok')}};
 const ctx={db,brokerageId:'office',sessionUserId:'agent',load:async()=>{loads++},crypto:{randomUUID:()=>String(++seq)},useEffect:fn=>{cleanup=fn()}};
 vm.runInNewContext(compiled,ctx);const first=[...channels.values()];assert.equal(first.length,2);assert.equal(first[0].filter.filter,'recipient_id=eq.agent');assert.equal(first[1].filter.filter,'brokerage_id=eq.office');first[0].callback();assert.equal(loads,1);cleanup();
 vm.runInNewContext(compiled,ctx);assert.equal(channels.size,4);first[0].callback();assert.equal(loads,1);cleanup();
 failSecond=true;assert.doesNotThrow(()=>vm.runInNewContext(compiled,ctx));cleanup();assert.equal(new Set(removed).size,6);
});

test('incomplete setup opens each login only after the profile prompt settles; completed setups stay closed',()=>{
 const eligible={loaded:true,complete:false,manual:false,profileSettled:true,deferred:false};
 assert.equal(shouldShowGettingStarted(eligible),true);
 assert.equal(shouldShowGettingStarted({...eligible,loaded:false}),false);
 assert.equal(shouldShowGettingStarted({...eligible,profileSettled:false}),false);
 assert.equal(shouldShowGettingStarted({...eligible,profileSettled:false,manual:true}),false);
 assert.equal(shouldShowGettingStarted({...eligible,deferred:true}),false);
 assert.equal(shouldShowGettingStarted({...eligible,deferred:true,manual:true}),true);
 assert.equal(shouldShowGettingStarted({...eligible,complete:true,manual:true}),false);
 assert.equal(shouldShowGettingStarted({...eligible,complete:setupComplete({...initialProgress,dismissed:true,remind_after:'2099-01-01'},[{done:false}])}),true);
 const src=read('app/launch-experience-250.tsx');
 assert.match(src,/deferral.checked&&deferral.sessionId===sessionId/);
 assert.match(src,/deferred:!autoPrompt\|\|deferredThisMount\|\|deferral.deferred/);
 assert.match(src,/setManualOpen\(false\);onDeferSetup\(\)/);
 assert.match(src,/deferThisLogin\(sessionStorage,userId,sessionId,'setup'\)/);
 assert.match(src,/remindLater\(\);step.open\(\)/);
});
