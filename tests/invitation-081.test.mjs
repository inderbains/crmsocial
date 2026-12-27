import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const page=read('app/accept-invitation/page.tsx'),edge=read('supabase/functions/agent-office/index.ts'),sql=read('supabase/081_agent_invitation_activation.sql');
test('legacy managed invitation uses the explicit activation route and keeps the token in the fragment',()=>{
 const home=read('app/page.tsx');
 assert.match(edge,/inviteUrl\.searchParams\.set\('rv_agent','activate'\)/);
 assert.match(edge,/inviteUrl\.searchParams\.set\('invite',a\.id\)/);
 assert.match(edge,/inviteUrl\.hash=new URLSearchParams\(\{token_hash:hash\}\)/);
 assert.doesNotMatch(edge,/searchParams\.set\('token_hash'|properties\.action_link/);
 assert.match(home,/q\.get\('rv_agent'\)==='activate'\)\{setRoute\('agent'\);return;/);
 assert.match(home,/route==='agent'\)return <AcceptInvitation/);
 assert.match(page,/new URLSearchParams\(url\.hash\.slice\(1\)\)\.get\('token_hash'\)/);
 assert.match(page,/token\.current=''/);
 assert.match(page,/window\.history\.replaceState\(null,'',window\.location\.pathname\+window\.location\.search\)/);
});
test('legacy activation verifies email, updates password, accepts agreement, and verifies the newly linked account',()=>{
 assert.match(page,/verifyOtp\(\{token_hash:token.current,type:'email'\}\)/);
 assert.match(page,/persistSession:false/);assert.match(page,/readOnly value=\{invite.email\}/);
 const password=page.indexOf('auth.updateUser({password})'),accept=page.indexOf("rpc('rv_accept_invitation'"),login=page.indexOf('normal.auth.signInWithPassword');
 assert.ok(password>=0&&accept>password&&login>accept);
 assert.match(page,/p_agreement:agreement\.id,p_agreed:agree/);
 assert.match(page,/checked\.data\.user\?\.id!==verifiedUser\.current/);
 assert.match(page,/membership\.data\.brokerage_id!==invite\.brokerage_id/);
});
test('server selects invited brokerage and blocks existing membership and expiry',()=>{assert.match(sql,/p.email is distinct from lower\(trim\(u.email\)\)/);assert.match(sql,/p.invitation_expires_at<now\(\)/);assert.match(sql,/exists\(select 1 from public.brokerage_members where user_id=u.id\)/);assert.match(sql,/values\(u.id,p.brokerage_id,'agent'\);/);assert.match(sql,/actual is distinct from p_expected/);assert.match(sql,/where id=auth.uid\(\) for update/);assert.doesNotMatch(sql,/on conflict\(user_id\) do nothing/)});
test('managed invitation delivery only targets the enrolled agent, and existing brokerage billing actions remain present',()=>{
 assert.match(edge,/mailBridge\(\{action:'managed-agent-invite',owner:u\.data\.user\.id,profileId:a\.id,to:a\.email/);
 assert.match(edge,/rv_invitation_preflight_092/);
 assert.match(edge,/link\.data\.user\.id!==invitedUid/);
 assert.doesNotMatch(edge,/GMAIL_APP_PASSWORD|RESEND_API_KEY/);
 for(const action of ['checkout','portal','STRIPE_SECRET_KEY'])assert.ok(edge.includes(action));
});
