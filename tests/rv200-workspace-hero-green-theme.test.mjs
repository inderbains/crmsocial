import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
const src=read('components/rv-marketing/TechnologyShowcase.tsx');
const css=read('components/rv-marketing/TechnologyShowcase.module.css');
const landing=read('components/rv-marketing/MarketingLanding.module.css');
test('hero laptop/phone show a dedicated workspace sign-in demo; CRM keeps its own pipeline video',()=>{
  for(const slug of ['workspace','workspace-mobile']){
    const video=readFileSync('public/realvolt-'+slug+'-motion.mp4');
    assert.equal(video.toString('ascii',4,8),'ftyp');
    assert.ok(video.includes(Buffer.from('avc1')));
    assert.ok(video.indexOf('moov')<video.indexOf('mdat'));
    assert.ok(video.length<450_000);
    const poster=readFileSync('public/realvolt-'+slug+'-poster.webp');
    assert.equal(poster.toString('ascii',8,12),'WEBP');
    assert.ok(poster.length<90_000);
  }
  assert.match(src,/const movie=slug==='hero'\?'workspace':slug==='crm'\|\|slug==='brokerage'/);
  assert.match(src,/const movie=slug==='hero'\?'workspace-mobile':slug==='transactions'/);
  assert.match(src,/<LaptopDevice slug="hero" priority=\{priority\} paused=\{demoPaused\}/);
  assert.match(src,/<CompactDevice slug="hero" kind="phone" paused=\{demoPaused\}/);
  assert.doesNotMatch(src,/<CompactDevice slug="hero" kind="tablet"/);
  assert.match(src,/My workspace/);
  assert.match(css,/\.laptopGlass\[data-screen=workspace\]\{background-image:url\('\/realvolt-workspace-poster.webp'\)/);
  const demo=read('scripts/marketing/realvolt-workspace-demo.html');
  for(const item of ['Sign in to RealVolt','My workspace','Monthly sales goal','Your applications','demo@example.com','Illustrative sign-in · No live account'])assert.ok(demo.includes(item));
});
test('the professional forest/sage marketing palette is scoped away from authentication',()=>{
  const publicCSS=landing.split('/* RV194:')[1];
  assert.match(publicCSS,/\.publicSite\{[^}]*--forest:#193e32/);
  assert.match(publicCSS,/\.publicSite \.heroContent h1 em\{color:#235e49/);
  assert.match(publicCSS,/\.publicSite \.hero\{[^}]*#dae9d9/);
  assert.match(publicCSS,/\.publicSite \.footer\{background:#162f27/);
  assert.doesNotMatch(publicCSS,/#5262e9|#26345a|#4557d9|#dce7ff/);
  assert.match(css,/\.showcase,\.detailSite\{--accent:#235e49/);
  assert.match(css,/\.showcase \.productSection\[data-product-section=crm\]\{background:radial-gradient\(ellipse at 50% 75%,#e1eee0/);
  assert.match(read('components/rv-marketing/MarketingLanding.tsx'),/if \(loginOnly\) return <div className=\{styles.site\}>\{authDialog\}<\/div>/);
});
