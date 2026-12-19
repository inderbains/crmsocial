import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {trialRegistrationProfile} from '../lib/rv-trial-registration-205.ts';
import {renderRegistrationInvite} from '../lib/rv-registration-mail-189.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const profile={email:'tester@example.test',plan:'agent',interval:'month',acknowledged:true,fullName:' Test Member ',phone:'+1 (604) 555-1234',brokerageName:'',officeAddress:''};
test('contact details are validated and raw payment fields are disallowed',()=>{
 assert.deepEqual(trialRegistrationProfile(profile,'agent'),{fullName:'Test Member',phone:'+1 (604) 555-1234',brokerageName:'',officeAddress:''});
 assert.equal(trialRegistrationProfile({...profile,cardNumber:'4242424242424242'},'agent'),null);
 assert.equal(trialRegistrationProfile({...profile,phone:'abcdefg'},'agent'),null);
 assert.equal(trialRegistrationProfile({...profile,fullName:'\nTest'},'agent'),null);
 assert.equal(trialRegistrationProfile({...profile,brokerageName:'Broker'},'agent'),null);
 assert.equal(trialRegistrationProfile({...profile,plan:'brokerage'},'brokerage'),null);
 assert.ok(trialRegistrationProfile({...profile,plan:'brokerage',brokerageName:'Test Brokerage',officeAddress:'123 Test Street'},'brokerage'));
});
test('trial email explains start, pause, and lack of payment authorization; existing admin invitation remains unchanged',()=>{
 const a=renderRegistrationInvite('agent','https://clerk.realvolt.ca/v1/tickets/accept?ticket=synthetic',{name:'<New Member>'});
 assert.match(a.html,/Hello &lt;New Member&gt;/);assert.match(a.text,/one-month free trial/);assert.match(a.text,/No card is collected/);assert.match(a.text,/Access pauses/);
 assert.doesNotMatch(renderRegistrationInvite('agent','https://clerk.realvolt.ca/invite').text,/one-month free trial/);
});
test('trial timing is server-owned, only approved verified applicant data is shown and private record is scoped',()=>{
 const sql=read('supabase/205_membership_trial.sql');
 assert.match(sql,/NEW\.consumed_at AT TIME ZONE 'UTC'\)\+interval '1 month'/);
 assert.match(sql,/AFTER UPDATE OF status ON rv_registration_private\.approvals/);
 assert.match(sql,/rv202_reserve_registration\(p_email,p_plan,p_interval,p_acknowledged\)/);
 assert.match(sql,/WHERE email=lower\(u.email\) AND status='approved'/);
 assert.match(sql,/rv205_trial_status\(\)->>'state'='expired' THEN RETURN false/);
 assert.match(sql,/REVOKE ALL ON rv_registration_private\.trial_requests/);
 const ui=read('app/register/subscription-picker-190.tsx');
 assert.match(ui,/First month free/);assert.match(ui,/No card required/);assert.doesNotMatch(ui,/cc-number|cc-csc|cc-exp/);
 const client=read('app/clerk-sso/sso-client.tsx');assert.match(client,/setFullName\(admission.data.profile.full_name/);assert.match(client,/Activate free trial/);
});
