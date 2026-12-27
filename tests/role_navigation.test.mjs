import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const page=read('app/realvolt-workspace.tsx');
const home=read('app/workspace-home.tsx');
const meta=read('app/meta-connections.tsx');
const css=read('app/globals.css')+'\n'+read('app/workspace-layout-243.css');
test('Back Office menu depends on verified admin membership',()=>{
 assert.match(page,/page==='Back Office'&&isBrokerageAdmin\?backOfficeMenus/);
 assert.match(home,/isBrokerageAdmin\?\[\{name:'Back Office'/);
 assert.match(page,/rpc\('is_brokerage_admin'/);
 assert.match(page,/membership\.data\?\.role==='admin'&&membership\.data\.brokerage_id/);
 assert.match(page,/authorizedAdmin=!permission\.error&&permission\.data===true/);
 assert.match(page,/setIsBrokerageAdmin\(authorizedAdmin\)/);
 assert.match(page,/setIsBrokerageAdmin\(false\)/);
 assert.match(page,/p==='Back Office'&&!isBrokerageAdmin/);
});
test('Office-specific views are only rendered for brokerage admins',()=>{
 for(const office of ['Office Meta Accounts','Office DDF & Listings','Office Lead Routing','Brokerage Control']){
  assert.ok(page.includes(`page==='Back Office'&&isBrokerageAdmin&&sectionView==='${office}'`),office+' must have a protected view');
 }
 assert.match(page,/page==='Back Office'&&isBrokerageAdmin&&sectionView==='Office Meta Accounts'/);
});
test('Agent account cannot self-select a brokerage role',()=>{
 assert.doesNotMatch(home,/htmlFor="workspace-type"/);
 assert.match(home,/isBrokerageAdmin\?\[\{name:'Back Office'/);
 assert.doesNotMatch(home,/setIsBrokerageAdmin|from\('brokerage_members'\)\.(?:insert|update|upsert)/);
 assert.match(home,/kind:isBrokerageAdmin\?'brokerage':'individual'/);
 assert.match(page,/!\(saved\.page==='Back Office'&&!isBrokerageAdmin\)/);
 assert.match(page,/!\(destination\.page==='Back Office'&&!isBrokerageAdmin\)/);
});
test('Meta agent and brokerage views are fixed to navigation context',()=>{
 assert.match(meta,/const scope=initialScope/);
 assert.doesNotMatch(meta,/setScope/);
 assert.match(meta,/scope==='brokerage'&&!loading&&!officeId/);
 assert.match(meta,/rpc\('is_brokerage_admin'/);
});
test('Mobile navigation is responsive and accessible',()=>{
 assert.match(page,/aria-label="Open navigation"/);
 assert.match(page,/aria-expanded=\{mobileMenuOpen\}/);
 assert.match(page,/aria-label="Close navigation"/);
 assert.match(css,/\.rv-mobile-scrim/);
 assert.match(css,/@media\s*\(max-width:\s*760px\)/);
});

test('Initial workspace drafts and branding use the signed-in owner scope',()=>{
 assert.match(page,/db\.from\('social_drafts'\)\.select\('id,payload'\)\.eq\('user_id',u\.id\)/);
 assert.match(page,/db\.from\('brand_kits'\)\.select\('name,website,color'\)\.eq\('user_id',u\.id\)/);
 assert.match(page,/db\.from\('brokerage_members'\)\.select\('brokerage_id,role'\)\.eq\('user_id',u\.id\)/);
});
