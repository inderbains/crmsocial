import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('lib/rv-receiving-settings-182n.ts').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
const expected=[{type:'MX',name:'@',value:'receive.forge.rmta.net',priority:4,status:'verified'}];
const forge={exchange:'receive.forge.rmta.net.',priority:4};
function fixture(actual,records=expected,env={}){
 const calls=[];
 const domain={domain:'example.com',provider_id:'provider',brokerage_id:'office',ownership_token:'token',state:'verified'};
 const resolver=class{async resolveMx(){return actual;}};
 const provider=async(path,method='GET')=>{calls.push([path,method]);return {id:'provider',name:'example.com',status:'verified',capabilities:{receiving:'enabled'},records};};
 const verified=async(d,receive)=>calls.push(['verified',!!receive]);
 const db=()=>({rpc:async(name,args)=>{calls.push([name,args]);return {data:true};}});
 const proc={env:{RV_RESEND_INBOUND_ENABLED:'true',RV_RESEND_WEBHOOK_SECRET:'whsec_'+Buffer.alloc(16).toString('base64'),RV_RESEND_MANAGEMENT_API_KEY:'re_test',...env}};
 const mod=new Function('Resolver','domainProvider','verifiedDomain','db','process',stripTypeScriptTypes(source)+'\nreturn {compareReceivingMx,approveReceiving,receivingRecords};')(resolver,provider,verified,db,proc);
 return {mod,calls,domain};
}
test('current root MX must exclusively match provider names and priority',()=>{
 const {mod}=fixture([forge]);
 assert.equal(mod.compareReceivingMx(expected,[forge]).state,'matched');
 assert.equal(mod.compareReceivingMx(expected,[forge,{exchange:'mx1.hostinger.com',priority:5}]).state,'conflict');
 assert.equal(mod.compareReceivingMx(expected,[{...forge,priority:10}]).state,'pending');
 assert.equal(mod.compareReceivingMx(expected,[]).state,'pending');
});
test('approval cannot override another mail provider or missing webhook',async()=>{
 for(const f of [fixture([forge,{exchange:'mx2.hostinger.com',priority:10}]),fixture([forge],expected,{RV_RESEND_INBOUND_ENABLED:'false'})]){
  await assert.rejects(f.mod.approveReceiving('user','office',f.domain));
  assert.ok(!f.calls.some(([n])=>n==='rv182n_approve_receiving'));
 }
});
test('pending provider verification starts verification without approving inbox',async()=>{
 const f=fixture([forge],[{...expected[0],status:'pending'}]);
 await assert.rejects(f.mod.approveReceiving('user','office',f.domain),/verification started/);
 assert.ok(f.calls.some(([p,m])=>p.endsWith('/verify')&&m==='POST'));
 assert.ok(!f.calls.some(([n])=>n==='rv182n_approve_receiving'));
});
test('verified exclusive MX uses original ownership and protected approval RPC',async()=>{
 const f=fixture([forge]);await f.mod.approveReceiving('user','office',f.domain);
 assert.ok(f.calls.some(([n,v])=>n==='verified'&&v===true));
 assert.ok(f.calls.some(([n,v])=>n==='rv182n_approve_receiving'&&v.p_user==='user'&&v.p_brokerage==='office'));
});
