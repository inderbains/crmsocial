import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../app/'+p,import.meta.url),'utf8');
test('personal and office Send submit without a browser confirmation, keep selected sender validation',()=>{
 const personal=read('rv-mail.tsx'),office=read('brokerage-mail-147.tsx');
 assert.match(personal,/async function send\(e:FormEvent\)\{e.preventDefault\(\);if\(busy\|\|!data\|\|data.senderUnavailable\)return/);
 assert.match(personal,/expectedSender:data.sender.email/);
 assert.match(office,/async function compose\(\)\{if\(!sender\|\|sending\|\|busy\)return/);
 assert.match(office,/requestId:crypto.randomUUID\(\),expectedSender:sender/);
 assert.doesNotMatch(personal,/confirm\(/);assert.doesNotMatch(office,/confirm\(/);
});
test('agent assignments refresh without resetting profile inputs and are explicitly selected',()=>{
 const p=read('personal-email-settings-182k2.tsx');
 assert.match(p,/addEventListener\('focus'/);assert.match(p,/setInterval\(\(\)=>void refreshAssignment\(\),30000\)/);
 assert.match(p,/revision.current===version\)setData\(x\)/);
 assert.match(p,/New brokerage address assigned/);assert.match(p,/action:'enableBrokerageAddress'/);
 assert.match(p,/disableBrokerageAddress/);assert.match(p,/receivingApproved/);
});
test('settings sections are separately navigable and admin checks remain in place',()=>{
 const p=read('mail-settings-182k1.tsx');
 assert.match(p,/response.status===403/);assert.match(p,/result.enabled===true/);
 for(const name of ['personal','office'])assert.match(p,new RegExp("hidden=\\{selected!=='"+name+"'\\}"));
 assert.match(p,/showDomain=\{false\}/);assert.match(p,/ManagedDomain182F onChange=\{senderChanged\} section=/);for(const tab of ['agents','receiving','domain'])assert.ok(p.includes(`select('${tab}')`));
});
test('domain setup keeps exact provider records, safe receiving approval, and current assignment functionality',()=>{
 const p=read('managed-domain-182f.tsx'),dns=read('mail-design-236.tsx'),receiving=read('custom-receiving-182n.tsx'),agents=read('brokerage-agent-addresses-235.tsx');
 for(const action of ['begin','register','verify','activateSender'])assert.ok(p.includes("'"+action+"'"));
 assert.match(dns,/navigator.clipboard.writeText\(value\)/);assert.match(dns,/value=\{r.name\}/);assert.match(dns,/value=\{r.value\}/);
 assert.match(p,/Do not change existing root MX records/);
 assert.match(receiving,/receivingCanAutoCheck/);assert.doesNotMatch(receiving,/checked=\{consent\}/);assert.match(receiving,/onAction\('approveReceiving'\)/);
 assert.match(agents,/action:'assign'/);assert.match(agents,/action:'revoke'/);
});
test('one sent list opens selected content including retained attachments; no duplicate details list',()=>{
 const p=read('brokerage-mail-147.tsx'),history=read('mail-history-152.tsx');
 assert.match(p,/onOpen=\{id=>setSentOpen\(id\)\}/);
 assert.match(p,/message=\{sent.id\} archive shared/);assert.match(p,/Back to Sent/);
 assert.doesNotMatch(p,/Sent message details/);assert.match(history,/onClick=\{\(\)=>onOpen\(r.id\)\}/);
});


