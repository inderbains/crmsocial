import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
const tsx=read('components/rv-marketing/TechnologyShowcase.tsx');
const css=read('components/rv-marketing/TechnologyShowcase.module.css');
test('each single-image product uses separate display and keyboard perspective planes',()=>{
  const scene=tsx.split('export function ProductScene')[1].split('export function HomepageShowcase')[0];
  assert.equal((scene.match(/<img\b/g)||[]).length,1);
  assert.match(scene,/deviceLid/);assert.match(scene,/deviceDeck/);
  assert.match(css,/transform-style:preserve-3d/);
  assert.match(css,/transform:rotateX\(78deg\)/);
  assert.match(css,/rotateY\(var\(--rv-yaw\)\)/);
  assert.match(css,/deviceArrival 2\.4s/);
  assert.match(css,/background-image:var\(--keyboard-image\)/);
  assert.match(scene,/keyboardCrops/);
  for(const slug of ['hero','crm','transactions','signvolt','marketing','brokerage']){
    const matches=tsx.match(new RegExp(slug+': \\[([0-9, ]+)\\]'));
    assert.ok(matches,slug);
    const [left,top,width,height]=matches[1].split(',').map(Number);
    assert.ok(left>0&&top>0&&width>0&&height>0&&left+width<=1672&&top+height<=941);
  }
});
test('perspective animation follows signed scroll distance, preserves native scrolling and respects reduced motion',()=>{
  assert.match(tsx,/const travel = Math.max\(-1, Math.min\(1/);
  assert.match(tsx,/travel \* direction \* 32/);
  assert.match(tsx,/\.72 \+ eased \* \.34/);
  assert.match(tsx,/preference.matches \? '0deg'/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.match(css,/\.device\{transform:none!important;transition:none!important/);
  assert.doesNotMatch(tsx,/preventDefault\(|scrollTo\(/);
});
