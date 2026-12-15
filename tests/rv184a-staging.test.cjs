// Run: node --test tests/rv184a-staging.test.cjs (requires project TypeScript).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const target=path.join(__dirname,'../lib/rv-clerk-staging-184a.ts');
const compiled=ts.transpileModule(fs.readFileSync(target,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
assert.equal(compiled.diagnostics.filter(x=>x.category===ts.DiagnosticCategory.Error).length,0);
const mod=new Module(target,module);mod._compile(compiled.outputText,target);
const {stagingConfig,runStagingAction}=mod.exports;
const uid='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const id='12345678-1234-1234-1234-123456789abc';
const env={RV_CLERK_EXISTING_TEST_DB_ENABLED:'true',RV_CLERK_PRODUCTION_VERIFY:'true',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_live_test',CLERK_SECRET_KEY:'sk_live_test',NEXT_PUBLIC_SUPABASE_URL:'https://ilrylxpsbjxeluiuleyk.supabase.co',NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
const claims={iss:'https://clerk.realvolt.ca',azp:'https://realvolt.ca',sub:'user_3NTpWvtWrlJOshHY0DpPqsSGal7',role:'authenticated',sid:'sess_Test',exp:Math.floor(Date.now()/1000)+60};
const token=c=>['e30',Buffer.from(JSON.stringify(c)).toString('base64url'),'testsignature'].join('.');
const req=(action='load',options={})=>new Request('https://realvolt.ca/api/rv-clerk-staging/',{method:'POST',headers:{host:'realvolt.ca',origin:'https://realvolt.ca',authorization:`Bearer ${token(claims)}`,...options.headers},body:JSON.stringify({action,id,...options.body})});
const noNetwork=()=>{throw new Error('unexpected network')};
const row={id,user_id:uid,full_name:'RV184B dummy contact',stage:'New Lead',source:'RV184B development fixture'};
function mock(replies){const calls=[];return {calls,fetch:async(url,opts)=>{calls.push({url,opts});const r=replies.shift();assert.ok(r!==undefined);return Response.json(r.body??r,{status:r.status??200});}};}
test('development guard denies other DB, secret keys, absent enable flag',()=>{assert.ok(stagingConfig(env));for(const patch of [{NEXT_PUBLIC_SUPABASE_URL:'https://aaaaaaaaaaaaaaaaaaaa.supabase.co'},{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_secret_no'},{RV_CLERK_EXISTING_TEST_DB_ENABLED:'false'},{NEXT_PUBLIC_SUPABASE_URL:'https://example.com'}])assert.equal(stagingConfig({...env,...patch}),null);});
test('wrong origin is denied',async()=>{assert.equal((await runStagingAction(req('load',{headers:{origin:'https://example.com'}}),env,noNetwork)).status,403)});
test('wrong subject and impersonation are denied',async()=>{for(const c of [{...claims,sub:'user_Other'},{...claims,act:{}},{...claims,exp:0}])assert.equal((await runStagingAction(req('load',{headers:{authorization:`Bearer ${token(c)}`}}),env,noNetwork)).status,401)});
test('invalid action/id is denied',async()=>{assert.equal((await runStagingAction(req('anything'),env,noNetwork)).status,400);assert.equal((await runStagingAction(req('delete',{body:{id:'bad'}}),env,noNetwork)).status,400)});
test('Supabase must verify token; upstream rejection stops reads',async()=>{const m=mock([{body:{message:'invalid jwt'},status:401}]);assert.equal((await runStagingAction(req(),env,m.fetch)).status,401);assert.equal(m.calls.length,1)});
test('wrong mapping stops reads',async()=>{const m=mock(['other']);assert.equal((await runStagingAction(req(),env,m.fetch)).status,403);assert.equal(m.calls.length,1)});
test('cross-owner visibility denies access',async()=>{const m=mock([uid,[{id}]]);assert.equal((await runStagingAction(req(),env,m.fetch)).body.code,'CROSS_OWNER_CHECK_FAILED');assert.equal(m.calls.length,2)});
test('successful load only returns selected own fields, uses bearer and staging URL',async()=>{const m=mock([uid,[],[row]]);const r=await runStagingAction(req(),env,m.fetch);assert.equal(r.status,200);assert.deepEqual(r.body.contacts,[{id,name:row.full_name,stage:row.stage,fixture:true}]);assert.ok(m.calls.every(c=>c.url.startsWith(env.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/')&&c.opts.headers.Authorization.startsWith('Bearer ')&&c.opts.headers.apikey===env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY&&c.opts.redirect==='error'))});
test('create fixture uses fixed owner, source, opt-out',async()=>{const m=mock([uid,[],[row],[row]]);assert.equal((await runStagingAction(req('create',{body:{user_id:'other',source:'other'}}),env,m.fetch)).status,200);const b=JSON.parse(m.calls[2].opts.body);assert.equal(b.user_id,uid);assert.equal(b.source,row.source);assert.equal(b.communication_consent,'Opted out')});
test('edit/delete are constrained by fixed owner, fixture source and UUID',async()=>{for(const action of ['rename','delete']){const changed={...row,full_name:'Dummy revised'};const m=mock([uid,[],[action==='rename'?changed:row],action==='rename'?[changed]:[]]);assert.equal((await runStagingAction(req(action,{body:{name:'Dummy revised'}}),env,m.fetch)).status,200);assert.ok(m.calls[2].url.includes(`id=eq.${id}&user_id=eq.${uid}&source=eq.RV184B%20development%20fixture`));assert.equal(m.calls[2].opts.method,action==='rename'?'PATCH':'DELETE')}});
test('missing fixture is not reported as success',async()=>{const m=mock([uid,[],[]]);assert.equal((await runStagingAction(req('delete'),env,m.fetch)).status,409)});
test('unexpected foreign row in load is not returned',async()=>{const m=mock([uid,[],[{...row,user_id:'other'}]]);const r=await runStagingAction(req(),env,m.fetch);assert.equal(r.status,403);assert.equal(r.body.contacts,undefined)});

test('existing main-login or bridge flag blocks pilot',()=>{for(const name of ['NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT','RV_CLERK_WORKSPACE_BRIDGE_ENABLED'])assert.equal(stagingConfig({...env,[name]:'true'}),null)});
test('non-fixture rows never returned',async()=>{const m=mock([uid,[],[{...row,source:'manual'}]]);assert.equal((await runStagingAction(req(),env,m.fetch)).status,403)});

test('rename saves supplied name and confirms returned list',async()=>{const changed={...row,full_name:'Dummy revised'};const m=mock([uid,[],[changed],[changed]]);const r=await runStagingAction(req('rename',{body:{name:'  Dummy revised  '}}),env,m.fetch);assert.equal(r.status,200);assert.deepEqual(JSON.parse(m.calls[2].opts.body),{full_name:'Dummy revised'});assert.equal(r.body.contacts[0].name,'Dummy revised');});
test('rename rejects blank, excessive or invalid names before network',async()=>{for(const name of ['', '   ', 'x'.repeat(101), 4, 'bad\nname'])assert.equal((await runStagingAction(req('rename',{body:{name}}),env,noNetwork)).body.code,'INVALID_NAME');});
test('rename reports failure if PATCH or subsequent read returns unchanged name',async()=>{const changed={...row,full_name:'Dummy revised'};for(const replies of [[uid,[],[row]],[uid,[],[changed],[row]]]){const m=mock(replies);assert.equal((await runStagingAction(req('rename',{body:{name:'Dummy revised'}}),env,m.fetch)).body.code,'RENAME_NOT_CONFIRMED');}});
