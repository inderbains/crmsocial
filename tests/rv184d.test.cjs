const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const source=fs.readFileSync(path.join(__dirname,'../lib/rv-clerk-workspace-184d.ts'),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
const m={exports:{}};new Function('module','exports',compiled)(m,m.exports);
const {permitWorkspaceRequest:allow,workspaceFetch}=m.exports;
const base='https://test.supabase.co';
const cases=[
 ['CRM read','/rest/v1/crm_contacts?select=id','GET',true,true],
 ['CRM create','/rest/v1/crm_contacts','POST',true,true],
 ['CRM edit','/rest/v1/crm_tasks','PATCH',true,true],
 ['CRM delete','/rest/v1/crm_notes','DELETE',true,true],
 ['readonly CRM write','/rest/v1/crm_contacts','POST',false,false],
 ['transaction read','/rest/v1/deal_files','GET',false,true],
 ['transaction write','/rest/v1/deal_files','PATCH',true,false],
 ['signing request','/functions/v1/signvolt','POST',true,false],
 ['storage upload','/storage/v1/object/signvolt-files/id','POST',true,false],
 ['payment RPC','/rest/v1/rpc/rv_pay_agent','POST',true,false],
 ['identity resolver','/rest/v1/rpc/rv_policy_user_uuid','POST',false,true],
 ['admin check','/rest/v1/rpc/is_brokerage_admin','POST',false,true],
 ['legacy auth','/auth/v1/user','GET',true,false],
 ['financial read','/rest/v1/agent_payouts','GET',true,false],
 ['unknown table','/rest/v1/anything','GET',true,false],
 ['external API','https://other.supabase.co/rest/v1/crm_contacts','GET',true,false],
 ['encoded path','/rest/v1/%63rm_contacts','GET',true,false],
 ['property publish','/rest/v1/property_pages','PATCH',true,false],
 ['open house write','/rest/v1/open_house_events','POST',true,false],
 ['social publishing','/rest/v1/social_drafts','PATCH',true,false],
];
for(const [name,url,method,write,expected] of cases)test(name,()=>assert.equal(allow(base,url.startsWith('https://')?url:base+url,method,write),expected));
test('closed session does not call network',async()=>{let called=false;const f=workspaceFetch(base,true,()=>false,async()=>{called=true;return new Response('[]')});await assert.rejects(f(base+'/rest/v1/crm_contacts'),/PILOT_SESSION_CLOSED/);assert.equal(called,false);});
test('blocked writes do not call network',async()=>{let called=false;const f=workspaceFetch(base,false,()=>true,async()=>{called=true;return new Response('[]')});await assert.rejects(f(base+'/rest/v1/deal_files',{method:'PATCH'}),/PILOT_ACTION_NOT_ENABLED/);assert.equal(called,false);});
test('approved fetch never follows redirect or caches',async()=>{const f=workspaceFetch(base,false,()=>true,async(_input,init)=>{assert.equal(init.redirect,'error');assert.equal(init.cache,'no-store');return new Response('[]')});assert.equal((await f(base+'/rest/v1/deal_files')).status,200);});
