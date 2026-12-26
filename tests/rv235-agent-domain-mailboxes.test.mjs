import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
const root=new URL('../',import.meta.url);
const read=p=>fs.readFileSync(new URL(p,root),'utf8');
const code=stripTypeScriptTypes(read('lib/rv-outbound-182l.ts').replace(/^import .*;\s*$/gm,'').replace(/export /g,''));
const route={id:'a',brokerage_id:'b',email:'agent@example.test',domain:'example.test',provider_id:'p',key_ciphertext:'sealed-fake',office_email:'office@example.test',ownership_token:'fake',state:'verified',ready:true};
function mocked(routes,live=true){
 const verification=[],unsealed=[],ownerCalls=[];
 const context={process:{env:{RV_MANAGED_EMAIL_LIVE:String(live)}},env:()=> 're_base',pilotMail:()=>false,provisionManaged:async()=>{},personalSender:async owner=>({id:'i',user_id:owner,email:'agent@realvolt.ca',display_name:'Agent'}),verifiedDomain:async d=>verification.push(d),unseal:(key,aad)=>{unsealed.push([key,aad]);return 're_fake';},db:()=>({rpc:async(name,args)=>{assert.equal(name,'rv235_agent_domain_route');ownerCalls.push(args.p_user);return {data:routes.shift()??null,error:null};},from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:null,error:null})})})};
 return {fn:vm.runInNewContext(code+'\n;({personalOutbound,personalOutboundIdentity})',context),verification,unsealed,ownerCalls};
}
test('agent uses only assigned address and original domain credential AAD',async()=>{const m=mocked([route,{...route}]);const x=await m.fn.personalOutbound('user');assert.equal(x.identity.email,route.email);assert.equal(x.domain,route.domain);assert.equal(x.key,'re_fake');assert.deepEqual(m.ownerCalls,['user','user']);assert.equal(m.unsealed[0][1],'rv182k:b:p:office@example.test');assert.equal(m.verification.length,1);});
test('public identity omits transport credential',async()=>{const m=mocked([route,route]);const x=await m.fn.personalOutboundIdentity('user');assert.equal(x.email,route.email);assert.equal(x.key,undefined);assert.equal(x.key_ciphertext,undefined);});
test('rejects invalid or shared addresses and unavailable domain',async()=>{for(const d of [{...route,email:route.office_email},{...route,email:'agent@other.test'},{...route,ready:false},{...route,key_ciphertext:null}]){const m=mocked([d]);await assert.rejects(m.fn.personalOutbound('user'),/unavailable/);assert.equal(m.unsealed.length,0);}});
test('revocation or change during verification fails closed',async()=>{for(const next of [null,{...route,ready:false},{...route,email:'other@example.test'},{...route,key_ciphertext:'changed'}]){const m=mocked([route,next]);await assert.rejects(m.fn.personalOutbound('user'),/changed/);assert.equal(m.unsealed.length,0);}});
test('unassigned or disabled uses existing RealVolt route',async()=>{const m=mocked([null]);assert.equal((await m.fn.personalOutbound('user')).identity.email,'agent@realvolt.ca');assert.equal(m.verification.length,0);});
test('release gate keeps existing route',async()=>{const m=mocked([route],false);assert.equal((await m.fn.personalOutbound('user')).identity.email,'agent@realvolt.ca');assert.equal(m.ownerCalls.length,0);});
test('migration restricts membership, retired aliases, exact private inbound and open-house sender',()=>{const sql=read('supabase/235_brokerage_agent_domain_mailboxes.sql');for(const pattern of [/enable row level security/i,/revoke all on public\.rv235_agent_mailboxes from public,anon,authenticated/i,/old.user_id is distinct from p_user/i,/a.email<>c.email/g,/a.revoked_at is null/g,/SELECT i.id,a.user_id,NULL::uuid,a.email/i,/rv235_guard_office_address/g,/rv235_retire_departing_member/g])assert.match(sql,pattern);assert.ok((sql.match(/select public\.rv235_personal_sender\(new\.owner_user_id\) into sender_email/g)||[]).length>=2);});
test('UI restricts assignment to admin endpoint and selection to account owner',()=>{assert.match(read('app/api/rv-mail/brokerage-agent-addresses/route.ts'),/rv147_admin/);assert.match(read('app/api/rv-mail/personal-settings/route.ts'),/rv235_toggle_agent_mailbox.*p_user:u.id/);assert.match(read('app/personal-email-settings-182k2.tsx'),/Use brokerage domain/);});
