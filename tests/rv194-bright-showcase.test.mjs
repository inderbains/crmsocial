import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {technologyProducts} from '../components/rv-marketing/technology-content.ts';
const read=path=>readFileSync(path,'utf8');

test('the bright product tour preserves optimized local illustrations and one device per chapter',()=>{
  for(const slug of ['hero',...technologyProducts.map(p=>p.slug)]){
    const file=readFileSync('public/realvolt-showcase-'+slug+'.webp');
    assert.equal(file.subarray(0,4).toString(),'RIFF');
    assert.equal(file.subarray(8,12).toString(),'WEBP');
    assert.ok(file.length<350_000,slug+' preview must stay optimized');
  }
  const landing=read('components/rv-marketing/MarketingLanding.tsx');
  const showcase=read('components/rv-marketing/TechnologyShowcase.tsx');
  assert.match(landing,/<ProductScene slug="hero" priority\/>/);
  const laptop=showcase.split('function LaptopDevice')[1].split('function CompactScreen')[0];
  assert.equal((laptop.match(/<img\b/g)||[]).length,1);
  assert.match(laptop,/realvolt-showcase-/);
  assert.match(laptop,/photoLaptop/);
  assert.match(laptop,/laptopPhotograph/);
  assert.match(showcase,/device=\{homepageDevices\[product.slug\]\}/);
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

test('the brighter theme is isolated from the sign-in and authenticated workspace',()=>{
  const landing=read('components/rv-marketing/MarketingLanding.tsx');
  const css=read('components/rv-marketing/MarketingLanding.module.css');
  const publicTheme=css.split('/* RV194: luminous editorial layout.')[1];
  assert.ok(publicTheme);
  assert.match(landing,/if \(loginOnly\) return <div className=\{styles.site\}>\{authDialog\}<\/div>/);
  assert.match(landing,/<div className=\{styles.publicSite\} data-rv-scroll-root data-rv-public-home="">/);
  assert.match(landing,/<RealVoltFooter variant="public"\/>\s*<\/div>\s*\{authDialog\}/);
  // Every visual override is under .publicSite, including within media queries.
  const selectors=[...publicTheme.matchAll(/(?:^|[{}])\s*([^{}]+?)(?=\{)/g)].map(m=>m[1].trim()).filter(s=>!s.startsWith('@'));
  const rules=selectors.filter(s=>!s.includes('*/'));
  assert.ok(rules.length>40);
  assert.ok(rules.every(s=>s.split(',').every(part=>part.trim().startsWith('.publicSite'))));
});
