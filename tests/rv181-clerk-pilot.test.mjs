import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
test('pilot is opt-in and requires development keys',()=>{
 const s=read('lib/rv-clerk-pilot-181.ts');
 for(const text of ['RV_CLERK_PILOT_ENABLED','pk_test_','sk_test_','NEXT_PUBLIC_BASE_PATH']) assert.ok(s.includes(text));
});
test('proxy keeps existing rewrite and scopes Clerk to the pilot',()=>{
 const s=read('proxy.ts'); assert.match(s,/'\/clerk-pilot'/); assert.match(s,/authRoutes\.some/); assert.match(s,/authorizedParties/); assert.match(s,/rewriteAgentWebsite\(request\) \|\| NextResponse.next\(\)/);
});
test('pilot does not grant existing access or use service role',()=>{
 const s=read('app/clerk-pilot/page.tsx'); assert.match(s,/await auth\(\)/); assert.match(s,/if \(!userId\)/); assert.match(s,/staging.hostname === current.hostname/); assert.match(s,/sb_publishable_/); assert.match(s,/data === userId/); assert.doesNotMatch(s,/SERVICE_ROLE|auth\.admin|signInWithPassword/);
});
test('staging diagnostic is invoker only',()=>{
 const s=read('supabase/181_clerk_STAGING_ONLY.sql'); assert.match(s,/security invoker/); assert.doesNotMatch(s,/auth\.uid\(/); assert.match(s,/revoke all/i);
});
