import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {annualPrice,validOffer} from '../lib/rv-subscription-offers-190.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('annual offers use exact cents and support zero discount',()=>{
 assert.equal(annualPrice(4999,2),49990);assert.equal(annualPrice(6999,2),69990);assert.equal(annualPrice(4999,0),59988);
 for(const [c,m] of [[0,2],[49,2],[4999,-1],[4999,7],[4999,1.5],[12.34,2]])assert.throws(()=>annualPrice(c,m));
});
test('invalid public offers are not displayed',()=>{
 const offer={code:'agent',name:'Independent',monthly_cents:4999,annual_cents:49990,annual_free_months:2,trial_days:30};
 assert.equal(validOffer(offer),true);assert.equal(validOffer({...offer,trial_days:91}),false);assert.equal(validOffer({...offer,annual_cents:1}),false);assert.equal(validOffer({...offer,code:'admin'}),false);
});
test('new registration picker does not open paid workspace; ordinary invites stay gated',()=>{
 const s=read('app/register/membership-registration.tsx');assert.match(s,/if\(!invitation&&!registrationInvite&&!hasTicket&&!pilotRegistration\)return <SubscriptionPicker190/);
 assert.match(s,/plan&&\(invitation\|\|registrationInvite\|\|hasTicket\)&&<SignUp/);
 const edge=read('supabase/functions/rv-saas-checkout/index.ts');
 assert.match(edge,/key\.startsWith\('sk_test_'\)/);assert.match(edge,/rv190_test_quote/);assert.match(edge,/payment_method_collection:'always'/);assert.match(edge,/trial_period_days:trial/);assert.match(edge,/!q\.data\.checkout_allowed/);
});
