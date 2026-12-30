import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function load(p,extra={}){
 const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,...extra});
 return module.exports;
}
const {profileComplete,profilePromptVisible,loginSessionId,deferredThisLogin,deferThisLogin}=load('lib/rv253-profile-prompt.ts',{atob});
test('every incomplete account is eligible irrespective of creation date, and saved profiles are not prompted',()=>{
 assert.equal(profileComplete(null),false);
 assert.equal(profileComplete({full_name:'Agent',public_email:'',public_phone:''}),false);
 assert.equal(profileComplete({full_name:'Agent',public_email:'agent@example.invalid',public_phone:''}),true);
 assert.equal(profileComplete({full_name:'Agent',public_email:'',public_phone:'6045550123'}),true);
 assert.equal(profilePromptVisible(true,false,false),true);
 assert.equal(profilePromptVisible(true,true,false),false);
 assert.equal(profilePromptVisible(false,false,false),false);
});
test('remind me later applies to this login only, including navigation or reload',()=>{
 const map=new Map(),storage={getItem:key=>map.get(key),setItem:(k,v)=>map.set(k,v)};
 const jwt=id=>'x.'+Buffer.from(JSON.stringify({session_id:id,private:'not stored'})).toString('base64url')+'.x';
 assert.equal(loginSessionId(jwt('session-one')),'session-one');
 assert.equal(loginSessionId('invalid'),'');
 deferThisLogin(storage,'agent-1',loginSessionId(jwt('session-one')));
 assert.equal(deferredThisLogin(storage,'agent-1','session-one'),true);
 assert.equal(deferredThisLogin(storage,'agent-1','session-two'),false);
 assert.equal(deferredThisLogin(storage,'agent-2','session-one'),false);
 assert.equal(profilePromptVisible(true,false,true),false);
 assert.deepEqual([...map.values()],['session-one']);
});
test('profile popup uses owner profile data only, is workspace-wide, and optional setup waits for its turn',()=>{
 const popup=read('app/profile-completion-253.tsx'),workspace=read('app/realvolt-workspace.tsx'),checklist=read('app/launch-experience-250.tsx');
 assert.match(popup,/\.eq\('user_id',userId\)/);
 assert.match(popup,/upsert\(\{user_id:userId,\.\.\.values\},\{onConflict:'user_id',defaultToNull:false\}\)/);
 assert.match(popup,/setComplete\(true\)/);assert.match(popup,/className=\{s.remindButton\}/);
 assert.match(popup,/session\.data\.session\?\.user\.id!==userId/);
 assert.match(workspace,/<\/main>\s*<ProfileCompletion key=\{user.id\}/);
 assert.match(checklist,/const popupOpen=shouldShowGettingStarted/);
 assert.match(popup,/settled:checked&&!open/);
 assert.match(workspace,/onPromptStatus=\{handleProfilePromptStatus\}/);
 assert.match(workspace,/profileSettled=\{profilePromptStatus.userId===user.id&&profilePromptStatus.settled\}/);
 assert.match(workspace,/setSetupDeferred\(false\);setPage/);
 assert.match(checklist,/>Getting Started<\/button>/);
 assert.match(read('app/launch-experience-250.module.css'),/\.remindButton\{\s*border|\.remindButton \{/);
});
test('single active dashboard owner hides four stale copies and later added copies without deleting React nodes',()=>{
 let observer,scope;
 class Observer{constructor(fn){this.fn=fn;observer=this}observe(){}disconnect(){this.disconnected=true}}
 const {claimDashboardPanel}=load('lib/rv253-dashboard-owner.ts',{MutationObserver:Observer});
 function panel(label){const attrs=new Set();return {label,hidden:false,inert:false,closest:()=>scope,hasAttribute:k=>attrs.has(k),setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),toggleAttribute(k,active){if(active)attrs.add(k);else attrs.delete(k)}}}
 const nodes=Array.from({length:4},(_,i)=>panel('old-'+i));const current=panel('current');nodes.push(current);
 scope={contains:n=>nodes.includes(n),querySelectorAll:()=>nodes};
 const release=claimDashboardPanel(current);
 const visible=()=>nodes.filter(n=>!n.hidden&&!n.inert&&n.hasAttribute('data-rv-dashboard-active')).map(n=>n.label);
 assert.deepEqual(visible(),['current']);assert.equal(nodes.length,5);
 const ghost=panel('new-stale-copy');ghost.setAttribute('data-rv-dashboard-active','');nodes.push(ghost);observer.fn();
 assert.deepEqual(visible(),['current']);assert.equal(ghost.hidden,true);assert.equal(ghost.inert,true);
 const next=panel('new-owner');nodes.push(next);const releaseNext=claimDashboardPanel(next);
 assert.deepEqual(visible(),['new-owner']);releaseNext();assert.deepEqual(visible(),['current']);
 release();assert.deepEqual(visible(),[]);assert.equal(observer.disconnected,true);
});
test('home renders exactly one personal dates invocation and all other modules hide lingering home slots',()=>{
 const home=read('app/workspace-home.tsx'),dates=read('app/personal-dates.tsx'),css=read('app/workspace-layout-243.css');
 assert.equal((home.match(/<PersonalDates\b/g)||[]).length,1);
 assert.match(home,/data-rv-dashboard-slot=""/);
 assert.match(dates,/if\(root\)panelRelease.current=claimDashboardPanel\(root\)/);
 assert.match(dates,/return <section className=\{styles.personalCard\} ref=\{attachPanel\} data-rv-dashboard-panel=""/);
 assert.match(dates,/isPanelActive\(\)/);
 assert.match(css,/data-rv-workspace-page="module"[^\n]*data-rv-dashboard-panel/);
 assert.match(read('app/SmartInbox037.module.css'),/:not\(\[data-rv-dashboard-active\]\)/);
});

test('profile and Getting Started deferrals are independent, user-specific and login-specific',()=>{
 const map=new Map(),storage={getItem:key=>map.get(key),setItem:(k,v)=>map.set(k,v)};
 deferThisLogin(storage,'agent-1','session-one');
 assert.equal(deferredThisLogin(storage,'agent-1','session-one','setup'),false);
 deferThisLogin(storage,'agent-1','session-one','setup');
 assert.equal(deferredThisLogin(storage,'agent-1','session-one','setup'),true);
 assert.equal(deferredThisLogin(storage,'agent-1','session-two','setup'),false);
 assert.equal(deferredThisLogin(storage,'agent-2','session-one','setup'),false);
 assert.equal(deferredThisLogin(storage,'agent-1','session-one','profile'),true);
 assert.equal(map.size,2);
});
