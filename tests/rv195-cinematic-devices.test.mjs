import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
const tsx=read('components/rv-marketing/TechnologyShowcase.tsx');
const css=read('components/rv-marketing/TechnologyShowcase.module.css');
test('each laptop preserves the entire photographed chassis under perspective motion',()=>{
  const scene=tsx.split('function LaptopDevice')[1].split('function CompactScreen')[0];
  assert.equal((scene.match(/<img\b/g)||[]).length,1);
  assert.match(scene,/laptopPhotograph/);
  assert.match(scene,/laptopSilhouettes\[slug\]/);
  assert.match(css,/clip-path:var\(--laptop-outline\)/);
  assert.match(css,/filter:drop-shadow/);
  assert.match(css,/transform-style:preserve-3d/);
  assert.match(css,/rotateY\(var\(--rv-yaw\)\)/);
  assert.doesNotMatch(scene,/deviceLid|deviceDeck|keyboardCrops/);
  const outlines=tsx.split('const laptopSilhouettes:')[1].split('function LaptopDevice')[0];
  for(const slug of ['hero','crm','transactions','signvolt','marketing','brokerage']){
    const line=outlines.split('\n').find(line=>line.trim().startsWith(slug+':'));
    assert.ok(line,slug);
    const coordinates=[...line.matchAll(/\[(\d+),(\d+)\]/g)].map(([,x,y])=>[Number(x),Number(y)]);
    assert.ok(coordinates.length>=16);
    assert.ok(coordinates.every(([x,y])=>x>=0&&x<=1672&&y>=0&&y<=941));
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
