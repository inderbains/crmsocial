import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const crm=read('app/crm.tsx');
const css=read('app/globals.css');
const primaryRule=css.match(/\.tabs\.crm-primary-tabs\s*\{([^}]+)\}/)?.[1]||'';
const sliderRule=css.match(/\.tabs\.crm-primary-tabs::before\s*\{([^}]+)\}/)?.[1]||'';

test('CRM primary sections remain ordered, icon-led and keyboard accessible',()=>{
 assert.match(crm,/className="tabs crm-primary-tabs" role="group" aria-label="CRM sections" data-active=\{tab\}/);
 const items=[...crm.matchAll(/\{name:'(Overview|Contacts|Pipeline|Tasks)',icon:(\w+)\}/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(items,[['Overview','LayoutDashboard'],['Contacts','Users'],['Pipeline','Kanban'],['Tasks','ListChecks']]);
 assert.match(crm,/crmPrimaryTabs\.map\(\(\{name:t,icon:Icon\}\)=>/);
 assert.match(crm,/aria-pressed=\{tab===t\} onClick=\{\(\)=>setTab\(t\)\}/);
 assert.match(crm,/<Icon size=\{20\} strokeWidth=\{1\.8\} aria-hidden="true"\/>/);
});

test('primary navigation spans the content width with four equal segments and zero gap',()=>{
 assert.match(primaryRule,/display:grid;/);
 assert.match(primaryRule,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\);/);
 assert.match(primaryRule,/gap:0;/);
 assert.match(primaryRule,/width:100%;/);
 assert.match(primaryRule,/border-radius:15px;/);
 assert.match(primaryRule,/overflow:hidden;/);
});

test('selection slider aligns with every section and does not intercept clicks',()=>{
 for(const [i,label] of ['Overview','Contacts','Pipeline','Tasks'].entries()){
  assert.ok(css.includes(`.tabs.crm-primary-tabs[data-active="${label}"]{--rv-crm-tab-index:${i}}`));
 }
 assert.match(sliderRule,/width:calc\(\(100% - 10px\)\/4\);/);
 assert.match(sliderRule,/transform:translateX\(calc\(var\(--rv-crm-tab-index\)\*100%\)\);/);
 assert.match(sliderRule,/pointer-events:none;/);
 assert.match(sliderRule,/background:linear-gradient/);
 assert.match(css,/\.tabs\.crm-primary-tabs>\.tab\.selected\{\s*background:transparent;\s*color:var\(--rv-crm-tab-active-text\)/);
});

test('mobile layout, reduced motion and custom themes are preserved; task filters stay intact',()=>{
 assert.match(css,/@media\(max-width:520px\)\{\s*\.tabs\.crm-primary-tabs>\.tab\{flex-direction:column;gap:5px;font-size:12px;min-height:61px\}/);
 assert.match(css,/\.tabs\.crm-primary-tabs>\.tab:focus-visible\{/);
 assert.match(css,/\.office-theme \.tabs\.crm-primary-tabs\{\s*--rv-crm-tab-active:var\(--green/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\s*\.tabs\.crm-primary-tabs::before,\.tabs\.crm-primary-tabs>\.tab\{transition:none\}/);
 assert.match(crm,/className="tabs">\{\['Open','Overdue','Today','Completed','All'\]\.map/);
});
