import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const mod={exports:{}};
vm.runInNewContext(ts.transpileModule(read('lib/agent-profile.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:mod,exports:mod.exports,URL});
const {normalizeAgentWebsite,safeWebsite}=mod.exports;
test('plain domains are automatically prefixed with HTTPS',()=>{
 for(const domain of ['rabaabbains.com','www.rabaabbains.com','realvolt.ca','agent.example.com/listings?sort=latest#homes','example.com:8443/path','éxample.ca']){
  assert.equal(normalizeAgentWebsite(domain),'https://'+domain);assert.equal(safeWebsite(normalizeAgentWebsite(domain)),true);
 }
 assert.equal(normalizeAgentWebsite('  rabaabbains.com  '),'https://rabaabbains.com');
});
test('explicit web addresses are preserved and empty website remains optional',()=>{
 for(const website of ['https://rabaabbains.com','http://example.com/about','https://example.com:8443/','https://127.0.0.1','http://localhost:3000']){
  assert.equal(normalizeAgentWebsite(website),website);
 }
 assert.equal(normalizeAgentWebsite(''),'');assert.equal(normalizeAgentWebsite('   '),'');
});
test('malformed URLs, unsupported schemes, credential-bearing URLs and oversized values are rejected',()=>{
 for(const website of ['not a site','example','https://','https:///example.com','/example.com','//example.com','ftp://example.com','javascript:alert(1)','data:text/html,hello','mailto:someone@example.com','name@example.com','https://user:pass@example.com','https://example.com\\other','https://bad..example.com','https://bad_.example.com','example.com:bad','example.com/'+ 'a'.repeat(300)]){
  assert.equal(normalizeAgentWebsite(website),null,website);
 }
});
test('editor accepts bare-domain input and normalizes both on blur and submission',()=>{
 const src=read('app/agent-marketing-editor.tsx');
 assert.match(src,/id="rv-agent-website" type="text" inputMode="url"/);
 assert.match(src,/onBlur=\{e=>\{const website=normalizeAgentWebsite\(e.currentTarget.value\)/);
 assert.match(src,/const website=normalizeAgentWebsite\(profile.website_url\)/);
 assert.match(src,/if\(website===null\)\{notify\('Enter a valid website address/);
 assert.match(src,/website_url:website,user_id:userId/);
 assert.match(src,/else\{patch\('website_url',website\)/);
 const result=ts.transpileModule(src,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});assert.equal(result.diagnostics.length,0);
});
