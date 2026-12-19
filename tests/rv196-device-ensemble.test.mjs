import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
const src=read('components/rv-marketing/TechnologyShowcase.tsx');
const css=read('components/rv-marketing/TechnologyShowcase.module.css');
const marketing=read('components/rv-marketing/MarketingLanding.module.css');

test('only the hero displays three device frames; every product section chooses one device',()=>{
  const scene=src.split('export function ProductScene')[1].split('export function HomepageShowcase')[0];
  assert.match(scene,/const hero=slug==='hero'/);
  const ensemble=scene.split('{hero ? <div className={styles.heroCluster}>')[1].split('</div> : device===')[0];
  assert.equal((ensemble.match(/<CompactDevice /g)||[]).length,2);
  assert.equal((ensemble.match(/<LaptopDevice /g)||[]).length,1);
  assert.match(ensemble,/slug="hero" kind="tablet"/);
  assert.match(ensemble,/slug="hero" kind="phone"/);
  assert.match(scene,/: device==='laptop' \? <LaptopDevice slug=\{slug\} priority=\{priority\} paused=\{demoPaused\}\/> : <CompactDevice slug=\{slug\} kind=\{device\} paused=\{demoPaused\}\/>/);
  for(const pair of ["crm: 'laptop'","transactions: 'phone'","signvolt: 'tablet'","marketing: 'phone'","brokerage: 'laptop'"]) assert.ok(src.includes(pair),pair);
  assert.match(src,/<ProductScene slug=\{product.slug\} device=\{homepageDevices\[product.slug\]\}/);
  assert.match(src,/<ProductScene slug=\{product.slug\} priority\/>/);
  assert.match(src,/const isDashboard = slug==='hero'/);
});

test('hero devices enter independently from outside the visible stage and remain still with reduced motion',()=>{
  assert.match(css,/@keyframes heroLaptopArrival\{0%\{[^}]*translate3d\(0,65vh,0\)/);
  assert.match(css,/@keyframes heroTabletArrival\{0%\{[^}]*translate3d\(-105vw/);
  assert.match(css,/@keyframes heroPhoneArrival\{0%\{[^}]*translate3d\(105vw/);
  assert.match(css,/\.heroCluster \.deviceIntro,\.heroCluster \.compactIntro\{animation:none!important\}/);
  assert.match(css,/\.heroCluster,\.compactDevice\{transform:none!important;transition:none!important/);
  assert.match(css,/\.scene\[data-device=phone\]>/);
  assert.match(css,/\.scene\[data-device=tablet\]>/);
  assert.match(css,/container-type:inline-size/);
});

test('transparent sticky top navigation is scoped only to the public marketing site',()=>{
  assert.match(marketing,/\.topbar\{position:sticky;top:0/);
  assert.match(marketing,/\.publicSite \.topbar\{background:transparent;border-bottom-color:transparent;backdrop-filter:blur\(20px\)/);
  assert.match(marketing,/\.publicSite \.mobileToggle\{background:#ffffff50/);
  assert.match(marketing,/\.publicSite\[data-rv-scrolled\] \.topbar\{background:#ffffffb3\}/);
  assert.match(src,/root.toggleAttribute\('data-rv-scrolled', window.scrollY > 12\)/);
  const landing=read('components/rv-marketing/MarketingLanding.tsx');
  assert.match(landing,/if \(loginOnly\) return <div className=\{styles.site\}>\{authDialog\}<\/div>/);
});

test('the hero uses real device photographs and overlays responsive screens on a compact WebP frame',()=>{
  const frame=readFileSync('public/realvolt-device-frames.webp');
  assert.equal(frame.toString('ascii',0,4),'RIFF');
  assert.equal(frame.toString('ascii',8,12),'WEBP');
  assert.ok(frame.length<100_000);
  assert.match(css,/\.laptopPhotograph\{[^}]*clip-path:var\(--laptop-outline\)/);
  assert.match(css,/background: url\('\/realvolt-device-frames\.webp'\) no-repeat/);
  assert.match(css,/\.compactDevice\[data-kind=tablet\]\{background-size:/);
  assert.match(css,/\.compactDevice\[data-kind=phone\] \.compactScreen\{inset:/);
});
