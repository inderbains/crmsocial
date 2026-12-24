import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizationCode,isActiveMembership,isSecureAuthorizationUrl,REDIRECT_URI,SUPABASE_URL} from '../src/policy.ts';
test('only exact PKCE callback with one code accepted',()=>{
  assert.equal(authorizationCode(REDIRECT_URI+'?code=abc'),'abc');
  for(const raw of [REDIRECT_URI+'?code=a&code=b',REDIRECT_URI+'?code=a#access_token=bad',REDIRECT_URI+'?error=bad&code=a',REDIRECT_URI+'?code=a&access_token=bad','ca.realvolt.mobile://wrong/callback?code=abc','https://example.org/?code=a'])assert.equal(authorizationCode(raw),null);
});
test('require secure authorization endpoint and S256',()=>{
  const u=new URL(SUPABASE_URL+'/auth/v1/authorize');
  Object.entries({provider:'custom:clerk-realvolt',redirect_to:REDIRECT_URI,code_challenge_method:'s256',code_challenge:'abc'}).forEach(([k,v])=>u.searchParams.set(k,v));
  assert.equal(isSecureAuthorizationUrl(u.toString()),true);
  u.searchParams.set('code_challenge_method','plain');assert.equal(isSecureAuthorizationUrl(u.toString()),false);
  u.searchParams.set('code_challenge_method','s256');u.hostname='example.org';assert.equal(isSecureAuthorizationUrl(u.toString()),false);
});
test('only active verified-plan member is admitted',()=>{
  const base={state:'active',subject:'user_Example1',plan:'agent',brokerage_id:null};
  assert.equal(isActiveMembership(base),true);
  for(const m of [{...base,state:'new'},{...base,state:'invited'},{...base,plan:'admin'},{...base,plan:'brokerage'},{...base,subject:''},{...base,brokerage_id:'a'}])assert.equal(isActiveMembership(m),false);
  assert.equal(isActiveMembership({...base,plan:'invited',brokerage_id:'ec5317dc-efac-4bbb-8ee6-d19ab9398ffe'}),true);
});
