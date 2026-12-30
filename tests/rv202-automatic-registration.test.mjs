import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('both membership cards expose a real no-charge email registration form without an admin flag',()=>{
 const s=read('app/register/subscription-picker-190.tsx');
 assert.match(s,/selected\?<form className=\{styles.emailForm\} onSubmit=\{register\}/);
 assert.match(s,/Send secure signup link/);
 assert.match(s,/continue with Google or create a password for that same email address/i);
 assert.match(s,/fetch\('\/api\/rv-registration\/self-service\/'/);
 assert.match(s,/JSON\.stringify\(\{email,plan:selected.code,interval,acknowledged:ack,fullName,phone,/);
 assert.match(s,/No card required, no payment, and no automatic conversion/);
 assert.doesNotMatch(s,/Online paid registration is not available yet/);
});
test('automatic invitations are origin-bound, server-reserved and never returned to callers',()=>{
 const s=read('app/api/rv-registration/self-service/route.ts');
 assert.match(s,/origin'\)!=='https:\/\/realvolt.ca'/);
 assert.match(s,/boundedJSON\(req,4096\)/);
 assert.match(s,/body\?\.acknowledged!==true/);
 assert.match(s,/rv205_reserve_registration/);
 assert.match(s,/ignoreExisting:false/);
 assert.match(s,/notify:false/);
 assert.match(s,/rv_self_service_202===true/);
 assert.match(s,/url\.origin!=='https:\/\/clerk.realvolt.ca'/);
 assert.match(s,/deliverResend/);
 assert.match(s,/rv202_finish_registration/);
 assert.doesNotMatch(s,/rv_platform_email_verified|rv189_approve_registration|stripe\.checkout|return respond\(\{url/);
});
test('database keeps bounded requests, no forged owner approvals and no activation before delivery',()=>{
 const s=read('supabase/202_automatic_registration.sql');
 assert.match(s,/now\(\)\+interval '7 days',10\) ON CONFLICT\(singleton\) DO NOTHING/);
 assert.match(s,/FOR UPDATE/);
 assert.match(s,/p_acknowledged IS DISTINCT FROM true/);
 assert.match(s,/VALUES\(address,p_plan,'revoked',NULL,'self_service'/);
 assert.match(s,/SET status='approved',invitation_status='sent'/);
 assert.match(s,/GRANT EXECUTE ON FUNCTION .* TO service_role/);
 assert.match(s,/REVOKE ALL ON FUNCTION .* FROM PUBLIC,anon,authenticated,service_role/);
 assert.match(s,/rv190_public_offers/);
 assert.match(s,/preferred_interval/);
 assert.doesNotMatch(s,/GRANT.*TO authenticated|DELETE FROM auth\.users|stripe\\.checkout|rv_clerk_enroll_186\(/i);
});


test('open signup has no fixed deadline or lifetime cap, while retaining server safeguards',()=>{
 const migration=read('supabase/260_open_self_service_registration.sql');
 assert.match(migration,/ALTER COLUMN max_requests DROP NOT NULL/);
 assert.match(migration,/enabled=true, closes_at='infinity'::timestamptz, max_requests=NULL/);
 const s=read('supabase/202_automatic_registration.sql');
 assert.match(s,/NOT w.enabled OR w.closes_at<=now\(\)/);
 assert.match(s,/last_attempt_at>now\(\)-interval '1 hour'\)>=5/);
 assert.doesNotMatch(read('app/register/subscription-picker-190.tsx'),/Limited early-access registration/);
 assert.doesNotMatch(read('app/api/rv-registration/self-service/route.ts'),/limited free-trial registration window/);
});

