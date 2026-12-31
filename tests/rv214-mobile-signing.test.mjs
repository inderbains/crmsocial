import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {signingFieldOrder,nextSigningField,zoomForSigningField} from '../lib/rv-signvolt-mobile-214.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const f=(id,page,y,x,w=.22,required=true,kind='signature')=>({id,page,y,x,w,h:.045,required,kind,recipient_id:'r'});
test('jump to a required field in document order, skipping completed and optional fields',()=>{
 const fields=[f('four',2,.6,.1),f('two',1,.4,.2),f('three',1,.4,.7,.22,false),f('one',1,.1,.1)];
 const completed=new Set(['one']);const done=x=>completed.has(x.id);
 assert.deepEqual(signingFieldOrder(fields).map(x=>x.id),['one','two','three','four']);
 assert.equal(nextSigningField(fields,done).id,'two');
 completed.add('two');assert.equal(nextSigningField(fields,done,'two').id,'four');
 completed.add('four');assert.equal(nextSigningField(fields,done),undefined);
 completed.delete('one');assert.equal(nextSigningField(fields,done,'four').id,'one');
 assert.deepEqual(fields.map(x=>x.id),['four','two','three','one']);
});
test('phone zoom fits broad fields, enlarges very small initials, and never exceeds 200%',()=>{
 assert.equal(zoomForSigningField(f('signature',1,.1,.1),360),100);
 assert.equal(zoomForSigningField(f('initial',1,.1,.1,.045,true,'initials'),360),200);
 assert.equal(zoomForSigningField(f('small',1,.1,.1,.08),390),150);
 assert.equal(zoomForSigningField(f('small',1,.1,.1,.005),320),200);
 assert.equal(zoomForSigningField(f('small',1,.1,.1),0),100);
});
test('mobile navigation waits for a rendered target page and does not automatically sign or submit',()=>{
 const portal=read('app/sign-portal.tsx'),css=read('app/sign-portal-206.css');
 assert.match(portal,/renderedView\?\.pdf===pdf&&renderedView.page===page&&renderedView.width===renderWidth/);
 assert.match(portal,/setRenderedView\(\{pdf,page,width:renderWidth\}\);void reportDocumentOpened\(\)/);
 assert.match(portal,/if\(ownComplete\(f\)\|\|!value\)return/);
 assert.doesNotMatch(portal,/if\(!mobile\(\)\|\|ownComplete\(f\)/);
 assert.match(portal,/if\(next\)goToField\(next\);else setActiveId\(''\)/);
 assert.match(portal,/onClick=\{canFinish\?reviewFinish:nextRequired\}/);
 assert.match(portal,/disabled=\{busy\|\|!!missing.length\|\|!consent\|\|!name.trim\(\)\}/);
 assert.match(portal,/await call\('submit',\{legal_name:name,values,consent\}\)/);
 assert.equal((portal.match(/call\('submit'/g)||[]).length,1);
 assert.match(css,/env\(safe-area-inset-bottom,0px\)/);
 assert.match(css,/\.sv214-checklist\[data-expanded=false\]\{display:none\}/);
});
test('mobile downloads open a tab in the user gesture with an explicit fallback link, and drawing uses touch-safe canvas',()=>{
 const portal=read('app/sign-portal.tsx'),pad=read('app/signature-pad.tsx'),css=read('app/sign-portal-206.css');
 assert.ok(portal.indexOf("window.open('about:blank','_blank')")<portal.indexOf("const d=await call('load');const url=kind"));
 assert.match(portal,/popup.opener=null/);assert.match(portal,/else setDownloadLink\(\{url,label:/);
 assert.match(portal,/target="_blank" rel="noopener noreferrer"/);
 assert.match(pad,/if\(!e.isPrimary\)return/);assert.match(pad,/height=\{mobilePad\?220:200\}/);
 assert.match(css,/\.sv206-public \.sv214-pad \.sv-sign-pad\{[^}]*touch-action:none/);
});
