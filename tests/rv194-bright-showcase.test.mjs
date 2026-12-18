import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {technologyProducts} from '../components/rv-marketing/technology-content.ts';
const read=path=>readFileSync(path,'utf8');

test('the bright product tour uses one optimized local illustration per product and a separate hero',()=>{
  for(const slug of ['hero',...technologyProducts.map(p=>p.slug)]){
    const file=readFileSync('public/realvolt-showcase-'+slug+'.webp');
    assert.equal(file.subarray(0,4).toString(),'RIFF');
    assert.equal(file.subarray(8,12).toString(),'WEBP');
    assert.ok(file.length<350_000,slug+' preview must stay optimized');
  }
  const landing=read('components/rv-marketing/MarketingLanding.tsx');
  const showcase=read('components/rv-marketing/TechnologyShowcase.tsx');
  assert.match(landing,/src="\/realvolt-showcase-hero\.webp"/);
  const scene=showcase.split('function ProductScene')[1].split('export function HomepageShowcase')[0];
  assert.equal((scene.match(/<img\b/g)||[]).length,1);
  assert.match(scene,/realvolt-showcase-/);
  assert.doesNotMatch(showcase,/floatCard|phoneMock|sceneObjects/);
  assert.match(showcase,/Illustrative product preview/);
  assert.match(showcase,/loading=\{priority\?'eager':'lazy'\}/);
});
test('the chapters fit the viewport without fixed height or forced scroll and keep mobile layouts accessible',()=>{
  const css=read('components/rv-marketing/TechnologyShowcase.module.css');
  assert.match(css,/min-height:calc\(100svh - 149px\)/);
  assert.match(css,/min-height:calc\(100svh - 129px\)/);
  assert.match(css,/grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css,/prefers-reduced-motion:reduce/);
  assert.doesNotMatch(css,/scroll-snap-type/);
  assert.doesNotMatch(read('components/rv-marketing/TechnologyShowcase.tsx'),/preventDefault\(|scrollTo\(/);
});
