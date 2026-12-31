import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const module={exports:{}};
vm.runInNewContext(ts.transpileModule(read('lib/rv250-deal-reminders.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports});
const {partitionDealReminders,reminderKey}=module.exports;
const row=(id,milestone,due_on,missing_count=0)=>({deal_id:id,address:'Fixture',milestone,due_on,missing_count});
test('milestone deadlines partition once, across month and year boundaries, including overdue and missing documents',()=>{
 const rows=[row('a','Deposit due','2026-12-27'),row('a','Subject removal','2027-01-05'),row('a','Completion','2027-01-06'),row('b','Possession','2027-01-02'),row('c','Missing required documents',null,2),row('b','Possession','2027-01-02')];
 const p=partitionDealReminders(rows,'2026-12-29');
 assert.deepEqual(Array.from(p.reminders,x=>x.milestone),['Deposit due','Missing required documents','Possession','Subject removal']);
 assert.deepEqual(Array.from(p.upcoming,x=>x.milestone),['Completion']);
 assert.equal(p.originalKeys.size,4);
 assert.ok(p.originalKeys.has(reminderKey('a','2027-01-05','Subject removal')));
});
test('empty and independent-agent reminder input is safe',()=>{
 const p=partitionDealReminders([],'2026-12-29');
 assert.equal(p.reminders.length,0);assert.equal(p.upcoming.length,0);
 const home=read('app/personal-dates.tsx');
 assert.match(home,/independentAgent\|\|database\?Promise.resolve/);
 assert.match(home,/partitionDealReminders\(independentAgent\?\[\]:dealReminders,today\)/);
 assert.match(home,/office:false/);
 assert.match(home,/!ownMilestoneKeys.has\(reminderKey/);
 assert.match(home,/completedReminderItems/);
});
test('onboarding respects existing account roles and uses existing navigation and persisted private progress',()=>{
 const w=read('app/realvolt-workspace.tsx'),g=read('app/launch-experience-250.tsx');
 assert.match(w,/<div className="rv-workspace-footer-slot no-print"><LaunchExperience key=\{user.id\} userId=\{user.id\} autoPrompt=\{onHome\} refreshKey=\{page\}/);
 assert.equal((w.match(/<LaunchExperience\b/g)||[]).length,1);
 assert.doesNotMatch(w,/launchExperience=\{<LaunchExperience/);
 assert.match(g,/deferred:!autoPrompt\|\|deferredThisMount\|\|deferral.deferred/);
 assert.match(g,/\[db,userId,independentAgent,refreshKey,manualOpen\]/);
 for(const route of ["navigate('My profile & billing')","navigate('CRM')","navigate('Transactions')","navigate('Back Office')"])assert.ok(w.includes(route));
 assert.match(g,/\.eq\('user_id',userId\)/);
 assert.match(g,/\.upsert\(\{user_id:userId,\.\.\.change\}/);
 assert.match(g,/\.\.\.\(!independentAgent\?/);
 assert.match(g,/\.\.\.\(isBrokerageAdmin\?/);
 assert.doesNotMatch(g,/service_role|\.from\('brokerage_members'\)\.insert/);
});
test('ticket privileges and metrics require verified platform owner and private ownership',()=>{
 const sql=read('supabase/250_launch_experience.sql'),owner=read('app/admin/launch-operations-250.tsx');
 assert.match(sql,/rv250_support_tickets ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/GRANT INSERT\(user_id,category,subject,message\)/);
 assert.match(sql,/GRANT UPDATE\(status,response\)/);
 assert.match(sql,/USING \(user_id=\(SELECT auth.uid\(\)\) OR \(SELECT public.rv_platform_email_verified\(\)\)\)/);
 assert.match(sql,/rv250_ticket_owner_update[\s\S]*?USING \(\(SELECT public.rv_platform_email_verified\(\)\)\)[\s\S]*?WITH CHECK/);
 assert.match(sql,/FUNCTION public.rv250_launch_metrics\(\)[\s\S]*?IF auth.uid\(\) IS NULL OR public.rv_platform_email_verified\(\) IS DISTINCT FROM TRUE/);
 assert.match(owner,/Live paid subscriptions and realized revenue are not connected/);
 assert.match(read('app/admin/page.tsx'),/data&&<LaunchOperations/);
});
test('deal reminders read only own active deals and ignore waived, completed or unneeded requirements',()=>{
 const sql=read('supabase/250_launch_experience.sql');
 assert.match(sql,/STABLE SECURITY INVOKER SET search_path=''/);
 assert.match(sql,/d.user_id=\(SELECT auth.uid\(\)\) AND d.rv_deleted_at IS NULL/);
 assert.match(sql,/d.rv_stage IN \('Accepted offer','Sold','Completed'\)/);
 assert.match(sql,/d.rv105_received_on IS NULL/);
 assert.match(sql,/r.rv_waived IS NOT TRUE AND r.document_id IS NULL/);
 assert.match(sql,/NOT coalesce\(d.rv215_direct_entry,false\)/);
 assert.doesNotMatch(sql,/UPDATE public\.deal_files|INSERT INTO public\.rv_transaction_notifications/);
});
test('help guides preserve existing policies and support route',()=>{
 const help=read('app/help/page.tsx');
 for(const id of ['contact','privacy','terms','cookies'])assert.ok(help.includes('id="'+id+'"'));
 assert.match(help,/Getting started guides/);assert.match(help,/Support tickets/);
 for(const file of ['realvolt-crm-motion.mp4','realvolt-transactions-motion.mp4','realvolt-signvolt-motion.mp4'])assert.ok(help.includes(file));
});
test('new and integrated TSX files transpile without syntax diagnostics',()=>{
 for(const file of ['app/launch-experience-250.tsx','app/admin/launch-operations-250.tsx','app/personal-dates.tsx','app/workspace-home.tsx','app/realvolt-workspace.tsx','app/admin/page.tsx','app/help/page.tsx']){
  const out=ts.transpileModule(read(file),{fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});
  assert.deepEqual(out.diagnostics?.filter(d=>d.category===ts.DiagnosticCategory.Error),[],file);
 }
});
