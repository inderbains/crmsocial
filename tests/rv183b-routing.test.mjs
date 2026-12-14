import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const read = p => readFileSync(new URL('../'+p,import.meta.url),'utf8');
function load(path, env, dependencies = {}) {
  const js = ts.transpileModule(read(path), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports = {};
  vm.runInNewContext(js,{exports,process:{env},URL,require:id=>{if (!(id in dependencies)) throw Error(id); return dependencies[id];}});
  return exports;
}
const dev = {NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_test_dummy',CLERK_SECRET_KEY:'sk_test_dummy',RV_CLERK_PILOT_ENABLED:'true',RV_CLERK_PILOT_ORIGIN:'https://realvolt.ca',NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT:'true',RV_CLERK_WORKSPACE_BRIDGE_ENABLED:'true',RV_CLERK_LINK_PROBE_ENABLED:'true'};
function routing(env) {return load('lib/rv-clerk-routing-183b.ts',env,{'./rv-clerk-pilot-181':load('lib/rv-clerk-pilot-181.ts',env),'./rv-clerk-main-login-pilot':load('lib/rv-clerk-main-login-pilot.ts',env)});}
test('only full development pilot configuration enables old login',()=>{
 assert.equal(routing(dev).mainLoginPilotAvailable(),true);
 for (const flag of ['RV_CLERK_PILOT_ENABLED','NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT','RV_CLERK_WORKSPACE_BRIDGE_ENABLED','RV_CLERK_LINK_PROBE_ENABLED']) assert.equal(routing({...dev,[flag]:'false'}).mainLoginPilotAvailable(),false);
 assert.equal(routing({...dev,NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_live_dummy',CLERK_SECRET_KEY:'sk_live_dummy'}).mainLoginPilotAvailable(),false);
 assert.equal(routing({...dev,NEXT_PUBLIC_BASE_PATH:'/app'}).mainLoginPilotAvailable(),false);
});
test('fallback is limited to exact entry routes',()=>{
 const {isLegacyLoginEntry:f}=routing(dev);
 for(const p of ['/login','/login/','/register/','/clerk-pilot/main-login/']) assert.equal(f(p),true);
 for(const p of ['/clerk-production/','/clerk-pilot/open-workspace/exchange/','/clerk-pilot/workspace-check/run/','/logout/','/register/step']) assert.equal(f(p),false);
});
test('production verification still requires production keys and explicit opt-in',()=>{
 const e={RV_CLERK_PRODUCTION_VERIFY:'true',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_live_dummy',CLERK_SECRET_KEY:'sk_live_dummy'};
 const origin=env=>load('lib/rv-clerk-production-183.ts',env).clerkProductionVerificationOrigin();
 assert.equal(origin(e),'https://realvolt.ca'); assert.equal(origin({...e,RV_CLERK_PRODUCTION_VERIFY:'false'}),null); assert.equal(origin({...e,NEXT_PUBLIC_BASE_PATH:'/app'}),null); assert.equal(origin({...e,...dev}),null);
});
