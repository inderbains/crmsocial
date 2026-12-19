import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync('components/rv-marketing/TechnologyShowcase.tsx','utf8');
const css=readFileSync('components/rv-marketing/TechnologyShowcase.module.css','utf8');
test('each module uses a distinct efficient, playable local H.264 MP4 with a static poster',()=>{
  const modules=['crm','transactions','signvolt','marketing','brokerage'];
  const assets=modules.map(slug=>readFileSync('public/realvolt-'+slug+'-motion.mp4'));
  assert.equal(new Set(assets.map(x=>x.length)).size,modules.length);
  assert.ok(assets.reduce((n,b)=>n+b.length,0)<900_000);
  modules.forEach((slug,i)=>{
    const b=assets[i];assert.equal(b.toString('ascii',4,8),'ftyp',slug);assert.ok(b.includes(Buffer.from('avc1')),slug);assert.ok(b.indexOf('moov')<b.indexOf('mdat'),slug);
    const poster=readFileSync('public/realvolt-'+slug+'-poster.webp');assert.equal(poster.toString('ascii',8,12),'WEBP',slug);
  });
  assert.match(source,/const movie=slug==='hero'\?'workspace-mobile':slug==='transactions'\|\|slug==='signvolt'\|\|slug==='marketing'\?slug:null/);
  assert.match(source,/compactVideoPlane[^>]*><ProductMotion slug=\{movie\}/);
  assert.match(source,/laptopGlass[^>]*>[\s\S]*?<ProductMotion slug=\{movie\}/);
  assert.match(source,/data-demo-module=\{slug\}/);
  assert.match(source,/const hasMotionDemo=hero\|\|slug==='crm'\|\|slug==='brokerage'\|\|device!=='laptop'/);
});
test('all chapter devices enter in 3D from outside the viewport, then replay on return',()=>{
  assert.match(source,/visibleHeight >= Math.min\(bounds.height\*\.28,viewport\*\.25\)/);
  assert.match(source,/element.dataset.rvEntered = 'true'/);
  assert.match(source,/bounds.bottom <= 0 \|\| bounds.top >= viewport/);
  assert.match(source,/element.dataset.rvEntered = 'false'/);
  assert.match(css,/--rv-entry-x:-105vw;--rv-entry-yaw:-51deg/);
  assert.match(css,/--rv-entry-x:105vw;--rv-entry-yaw:51deg/);
  assert.match(css,/\[data-rv-entered=true\].*\.deviceIntro/);
  assert.match(css,/\[data-rv-entered=true\].*\.compactIntro/);
  assert.match(css,/translate3d\(var\(--rv-entry-x\),12vh,-470px\) rotateY\(var\(--rv-entry-yaw\)\) rotateX\(27deg\)/);
  assert.match(css,/translate3d\(0,65vh,-560px\) rotateY\(-48deg\) rotateX\(34deg\)/);
  assert.match(css,/prefers-reduced-motion:reduce[\s\S]*?\.compactVideoPlane\{display:none!important\}/);
});
