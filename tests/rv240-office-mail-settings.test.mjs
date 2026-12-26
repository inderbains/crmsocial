import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('the brokerage has one office sender preference and no separate personal address setup',()=>{
 const m=read('app/rv-mail.tsx'),s=read('app/mail-settings-182k1.tsx'),o=read('app/brokerage-mail-147.tsx'),r=read('app/api/rv-mail/brokerage/route.ts');
 assert.doesNotMatch(m,/switchMailbox|My personal mail/);
 assert.match(s,/hideBrokerageSettings&&<div className="rvms-tabpanel"[^>]*><PersonalEmailSettings/);
 assert.match(o,/One shared Inbox/);
 assert.match(o,/chooseSender\(useCustom\)/);
 assert.match(o,/action:'activateSender'/);assert.match(o,/action:'disableSender'/);
 assert.match(r,/select\('email,status,enabled'\).eq\('brokerage_id',id\)/);
 assert.doesNotMatch(o,/Office address: \{managed.email\}/);
});
test('domain, agent addresses and receiving are independent views',()=>{
 const d=read('app/managed-domain-182f.tsx'),s=read('app/mail-settings-182k1.tsx');
 for(const [id,label] of [['domain','Custom domain'],['agents','Agent addresses'],['receiving','Incoming mail']]){
  assert.ok(s.includes(`select('${id}')`));assert.ok(s.includes(label));
  assert.ok(d.includes(`section==='${id}'`));
 }
 assert.match(d,/section==='agents'&&\(verified/);assert.match(d,/section==='receiving'&&/);
});
test('new private addresses are assigned only to agent role, no removal of existing messages',()=>{
 const r=read('app/api/rv-mail/brokerage-agent-addresses/route.ts'),a=read('app/brokerage-agent-addresses-235.tsx');
 assert.match(r,/select\('role'\).eq\('brokerage_id',id\).eq\('user_id',member\)/);
 assert.match(r,/target.data\?\.role!=='agent'/);
 assert.match(a,/filter\(m=>m.role==='agent'\)/);
 assert.doesNotMatch(r,/\.delete\(/);
});
test('receiving activation is automatic and requires exclusive DNS, provider and webhook checks',()=>{
 const c=read('app/custom-receiving-182n.tsx'),r=read('lib/rv-receiving-settings-182n.ts');
 assert.doesNotMatch(c,/Verify and activate Inbox|!consent/);assert.match(c,/data.inboundConfigured===true/);assert.match(c,/data.dns\?\.state==='matched'/);
 assert.match(r,/verifiedDomain\(d,true\)/);assert.match(r,/rv182n_approve_receiving/);
 assert.match(r,/dns.state!=='matched'/);
});

