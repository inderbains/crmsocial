import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('no-charge registration opens only via explicit server configuration and database window',()=>{
 const page=read('app/register/page.tsx'),flag=read('lib/rv-self-service-191.ts');
 assert.match(flag,/clerkMembershipPilotEnabled\(\) && process\.env\.RV_SELF_SERVICE_TEST==='true'/);
 assert.match(page,/if\(selfServiceTestEnabled\(\)\)/);
 assert.match(page,/rv191_pilot_open/);assert.match(page,/pilotRegistration=\{pilot==='1'&&selfService/);
 const picker=read('app/register/subscription-picker-190.tsx');assert.match(picker,/interval=.+&pilot=1/);assert.match(picker,/No card required/);
});
test('both pilot and invited memberships use verified native OAuth identity and separate RPCs',()=>{
 const s=read('app/clerk-sso/sso-client.tsx');
 assert.match(s,/rv191_pilot_status/);assert.match(s,/rv191_pilot_enroll/);assert.match(s,/rv_clerk_accept_invitation_186/);
 assert.match(s,/pilot\.data\.subject!==storedSubject/);assert.match(s,/p_acknowledged:pilotAck/);assert.match(s,/sessionStorage\.setItem\(INTERVAL,membershipInterval\)/);
 assert.ok(s.indexOf('rv191_pilot_status')<s.indexOf('setEnrolling(true)'));
});
