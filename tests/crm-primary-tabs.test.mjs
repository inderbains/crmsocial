import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const crm=read('app/crm.tsx');
const css=read('app/globals.css');
const primaryRule=css.match(/\.tabs\.crm-primary-tabs\s*\{([^}]+)\}/)?.[1]||'';

test('CRM primary sections remain ordered and selectable with accessible press state',()=>{
 assert.match(crm, /className="tabs crm-primary-tabs" role="group" aria-label="CRM sections"/);
 assert.match(crm, /\['Overview','Contacts','Pipeline','Tasks'\]\.map/);
 assert.match(crm, /aria-pressed=\{tab===t\} onClick=\{\(\)=>setTab\(t\)\}/);
});

test('primary navigation spans the content width with four equal segments and zero gap',()=>{
 assert.match(primaryRule,/display:grid;/);
 assert.match(primaryRule,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\);/);
 assert.match(primaryRule,/gap:0;/);
 assert.match(primaryRule,/width:100%;/);
 assert.match(primaryRule,/border-radius:999px;/);
 assert.match(primaryRule,/overflow:hidden;/);
 assert.match(css,/\.tabs\.crm-primary-tabs>\.tab:not\(:last-child\)\{border-inline-end:1px solid/);
 assert.match(css,/\.tabs\.crm-primary-tabs>\.tab\.selected\{\s*background:var\(--rv-crm-tab-active\)/);
});

test('compact layout and focus styling are limited to CRM primary tabs; task filters stay intact',()=>{
 assert.match(css,/@media\(max-width:520px\)\{\.tabs\.crm-primary-tabs>\.tab\{min-height:48px;font-size:14px\}\}/);
 assert.match(css,/\.tabs\.crm-primary-tabs>\.tab:focus-visible\{/);
 assert.match(css,/\.office-theme \.tabs\.crm-primary-tabs\{\s*--rv-crm-tab-active:var\(--green/);
 assert.match(crm, /className="tabs">\{\['Open','Overdue','Today','Completed','All'\]\.map/);
});
