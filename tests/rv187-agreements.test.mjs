import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const clerk=read('app/clerk-sso/sso-client.tsx'),legacy=read('app/accept-invitation/page.tsx'),component=read('app/brokerage-agreement.tsx'),style=read('app/brokerage-agreement.module.css');
test('both secure invitation paths send explicit consent and the exact server-issued agreement',()=>{
 for(const source of [clerk,legacy]){
  assert.match(source,/rv_agreement_invite_187/);assert.match(source,/AgreementReader offer=\{agreement\}/);
  assert.match(source,/AgreementConsent checked=\{agree\}/);assert.match(source,/p_agreement:agreement!?\.id,p_agreed:agree/);
 }
 assert.doesNotMatch(read('app/agent-account.tsx'),/rpc\('accept_office_invitation'/);
});
test('both profiles expose history, admin publishes versioned amendments, agent consents to exact offer',()=>{
 assert.match(read('app/office-agent-profile.tsx'),/tab==='Agreements'&&<BrokerageAgreementPanel/);
 assert.match(read('app/agent-account.tsx'),/p.user_id===userId&&<BrokerageAgreementPanel/);
 assert.match(component,/p_expected_version:latest\?\.version\|\|0/);
 assert.match(component,/p_agreement:latest.id,p_name:name.trim\(\),p_agreed:agree/);
 assert.match(component,/accepted_at/);assert.match(component,/pre.textContent=offer.document_text/);assert.doesNotMatch(component,/innerHTML/);
 assert.match(style,/max-height:360px/);assert.match(style,/overflow:auto/);
});
test('agreement UI sources transpile',()=>{for(const p of ['app/brokerage-agreement.tsx','app/clerk-sso/sso-client.tsx','app/accept-invitation/page.tsx','app/office-agent-profile.tsx','app/agent-account.tsx']){
 const r=ts.transpileModule(read(p),{fileName:p,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
 assert.equal((r.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,p);
}});
