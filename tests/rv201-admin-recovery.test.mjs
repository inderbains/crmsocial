import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readRecoveryFragment,recoveryPasswordError,ADMIN_RECOVERY_URL} from '../lib/rv-admin-recovery-201.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('the recovery destination is pinned to the canonical admin route',()=>{
 assert.equal(ADMIN_RECOVERY_URL,'https://realvolt.ca/admin/reset-password/');
});
test('only complete, nonduplicate recovery fragments are accepted',()=>{
 assert.deepEqual(readRecoveryFragment(''),{kind:'empty'});
 assert.deepEqual(readRecoveryFragment('#type=recovery&access_token=mock-access&refresh_token=mock-refresh'),{kind:'recovery',access_token:'mock-access',refresh_token:'mock-refresh'});
 for(const hash of ['#type=signup&access_token=a&refresh_token=b','#type=invite&access_token=a&refresh_token=b','#type=recovery&access_token=a','#type=recovery&access_token=a&access_token=b&refresh_token=c','#type=recovery&type=invite&access_token=a&refresh_token=b','#type=recovery&access_token=a&refresh_token=b&error=expired','#type=recovery&access_token=a%20b&refresh_token=c','#type=recovery&access_token=&refresh_token=b'])assert.equal(readRecoveryFragment(hash).kind,'invalid',hash);
});
test('passwords must match and avoid short or overlong bcrypt inputs',()=>{
 assert.equal(recoveryPasswordError('a long password!','a long password!'),null);
 assert.ok(recoveryPasswordError('short','short'));
 assert.ok(recoveryPasswordError('a long password!','different password!'));
 assert.ok(recoveryPasswordError('a'.repeat(73),'a'.repeat(73)));
 assert.ok(recoveryPasswordError('é'.repeat(37),'é'.repeat(37)));
});
test('request API does not send email for other accounts or use a privileged key',()=>{
 const code=read('app/api/rv-admin/password-reset/route.ts');
 assert.match(code,/req\.headers\.get\('origin'\)!==ADMIN_RECOVERY_ORIGIN/);
 assert.match(code,/boundedJSON\(req,1024\)/);
 assert.match(code,/if\(email!==OWNER_EMAIL\)return respond\(\{ok:true\}\)/);
 assert.match(code,/resetPasswordForEmail\(email,\{redirectTo:ADMIN_RECOVERY_URL\}\)/);
 assert.match(code,/NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY/);
 assert.doesNotMatch(code,/SUPABASE_SERVICE_ROLE_KEY|auth\.admin\./);
});
test('recovery is isolated, verified by the database, and never admits a user to the dashboard',()=>{
 const c=read('app/admin/reset-password/recovery-form.tsx'),admin=read('app/admin/page.tsx'),page=read('app/admin/reset-password/page.tsx');
 assert.match(c,/persistSession:false,autoRefreshToken:false,detectSessionInUrl:false/);
 assert.match(c,/history\.replaceState/);
 assert.ok(c.indexOf('window.history.replaceState')<c.indexOf('sb.auth.setSession'));
 assert.match(c,/sb\.auth\.getUser\(\)/);
 assert.match(c,/sb\.rpc\('rv_platform_admin_allowed'\)/);
 assert.match(c,/if\(await verifyOwner\(sb\)!==id\)throw/);
 assert.match(c,/sb\.auth\.updateUser\(\{password\}\)/);
 assert.match(c,/await discard\(sb\);setPhase\('done'\)/);
 assert.doesNotMatch(c,/rv_platform_admin_overview|rv_platform_email_verify|localStorage|sessionStorage/);
 assert.match(page,/referrer:'no-referrer'/);
 assert.match(admin,/href="\/admin\/reset-password\/">Forgot password\?/);
 assert.match(admin,/await requestCode\(\);setPhase\('verify'\)/);
 assert.match(admin,/rv_platform_email_verify/);
});
