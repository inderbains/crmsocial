import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const personal=read('app/personal-dates.tsx');
const workspace=read('app/realvolt-workspace.tsx');
const crm=read('app/crm.tsx');

function findExpression(source,predicate){
 const file=ts.createSourceFile('component.tsx',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 let found;
 function visit(node){if(found)return; if(predicate(node)){found=node;return} ts.forEachChild(node,visit)}
 visit(file);assert.ok(found,'Expected navigation code to exist');return found;
}
const reminder=findExpression(personal,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='openReminderTask').initializer.getText();
const listeners=findExpression(workspace,n=>ts.isCallExpression(n)&&n.expression.getText()==='useEffect'&&n.arguments[0]?.getText().includes('const openCrmReminder=')).arguments[0].getText();
const resolve=findExpression(crm,n=>ts.isCallExpression(n)&&n.expression.getText()==='useEffect'&&n.arguments[0]?.getText().includes('if(!initialTaskId||loading||error)')).arguments[0].getText();
const evaluate=(expression,context)=>vm.runInNewContext(stripTypeScriptTypes('('+expression+')',{mode:'transform'}),context);

function navigation({allowed=true}={}){
 const state={notices:[],history:[]};
 const window=new EventTarget();window.scrollTo=()=>{};
 const noop=()=>{};
 const cleanup=evaluate(listeners,{
  window, user:{id:'agent'},allowNavigation:()=>allowed,
  rememberNavigation:(...args)=>state.history.push(args),
  setNotificationTask:id=>state.taskId=id,setNotificationDeal:noop,setNotificationFocus:noop,
  setNotificationMail:noop,setNotificationSign:noop,setProfileAgent:noop,
  setPage:page=>state.page=page,setSectionView:section=>state.section=section,setMobileMenuOpen:noop
 })();
 const open=evaluate(reminder,{window,CustomEvent,notify:msg=>state.notices.push(msg)});
 return {state,open,cleanup};
}
function loadReminder(initialTaskId,tasks,contacts,overrides={}){
 const state={notices:[],consumed:0};
 evaluate(resolve,{initialTaskId,tasks,contacts,loading:false,error:'',
  setTab:tab=>state.tab=tab,setTaskFilter:filter=>state.filter=filter,
  setSelected:id=>state.contactId=id,setTaskEdit:task=>state.edit=task,
  notify:msg=>state.notices.push(msg),onInitialTaskHandled:()=>state.consumed++,
  ...overrides})()
 return state;
}
const task=(id,contact_id)=>({id,contact_id,title:'Follow up: Open House - 11883 river road',due_date:'2026-12-22',completed:false,priority:'High'});

test('the dashboard row and chevron use the working CRM reminder navigation',()=>{
 assert.match(personal,/onOpen:\(\)=>openReminderTask\(x\)/);
 assert.match(read('app/SmartInbox037.tsx'),/onClick=\{x.onOpen\}/);
 assert.match(workspace,/initialTaskId=\{notificationTask\} onInitialTaskHandled=\{clearNotificationTask\}/);
 assert.match(crm,/from\(table\)\.select\('\*'\)\.eq\('user_id',userId\)/);
 assert.match(crm,/from\('crm_tasks'\)\.update\(values\)\.eq\('id',id\)\.eq\('user_id',userId\)/);
});
test('same-address Open House reminders open the exact selected task and linked visitor',()=>{
 const a=task('task-a','visitor-a'),b=task('task-b','visitor-b'),nav=navigation();
 nav.open(b);
 assert.equal(nav.state.page,'CRM');
 assert.equal(nav.state.section,'Follow-ups');
 assert.deepEqual(nav.state.history,[['CRM','Follow-ups']]);
 assert.equal(nav.state.taskId,'task-b');
 assert.equal(nav.state.notices.length,0);
 const result=loadReminder(nav.state.taskId,[a,b],[{id:'visitor-a'},{id:'visitor-b'}]);
 assert.equal(result.contactId,'visitor-b');
 assert.equal(result.edit.id,'task-b');
 assert.equal(result.edit.due_date,b.due_date);
 assert.equal(result.consumed,1);
 nav.cleanup();
});
test('general reminders open the matching task without requiring a contact',()=>{
 const a=task('general',null),nav=navigation();
 nav.open(a);
 const result=loadReminder(nav.state.taskId,[a],[]);
 assert.equal(nav.state.section,'Follow-ups');
 assert.equal(result.contactId,null);
 assert.equal(result.edit.id,'general');
 assert.equal(result.tab,'Tasks');
 nav.cleanup();
});
test('missing task is reported after load; pending loads and failed requests do not consume the reminder',()=>{
 const missing=loadReminder('deleted',[],[]);
 assert.equal(missing.edit,null);
 assert.equal(missing.consumed,1);
 assert.equal(missing.notices.length,1);
 for(const overrides of [{loading:true},{error:'retry'}]){
  const pending=loadReminder('deleted',[],[],overrides);
  assert.equal(pending.consumed,0);
  assert.equal(pending.notices.length,0);
 }
});
test('navigation guard and unmounted listeners prevent unintended navigation',()=>{
 const nav=navigation({allowed:false});
 nav.open(task('task-a','visitor-a'));
 assert.equal(nav.state.page,undefined);
 assert.equal(nav.state.notices.length,1);
 nav.cleanup();
 const active=navigation();
 active.cleanup();active.open(task('task-b',null));
 assert.equal(active.state.page,undefined);
 assert.equal(active.state.notices.length,1);
});
test('all three changed TSX files parse and transpile',()=>{
 for(const source of [personal,workspace,crm]){
  const result=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.Preserve},reportDiagnostics:true});
  assert.deepEqual(result.diagnostics.filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
 }
});
