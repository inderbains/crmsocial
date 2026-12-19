import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(path,'utf8');
const src=read('components/rv-marketing/TechnologyShowcase.tsx');
const css=read('components/rv-marketing/TechnologyShowcase.module.css');
test('a genuine, efficient local MP4 plays in the original laptop frame with still fallbacks',()=>{
  const movie=readFileSync('public/realvolt-crm-motion.mp4');
  assert.equal(movie.toString('ascii',4,8),'ftyp');
  assert.ok(movie.includes(Buffer.from('avc1')),'H.264 video');
  assert.ok(movie.indexOf('moov')<movie.indexOf('mdat'),'fast-start metadata');
  assert.ok(movie.length<650_000,'Keep the motion video light for mobile');
  for(const name of ['crm','brokerage']){
    const poster=readFileSync('public/realvolt-'+name+'-poster.webp');
    assert.equal(poster.toString('ascii',8,12),'WEBP');
    assert.ok(poster.length<100_000);
  }
  assert.match(src,/<video[^>]*src=\{'\/realvolt-'\+slug\+'-motion\.mp4'\}[^>]*muted loop playsInline preload="none"/);
  assert.match(src,/poster=\{'\/realvolt-'\+slug\+'-poster\.webp'\}/);
  assert.match(src,/const movie=slug==='hero'\?'workspace':slug==='crm'\|\|slug==='brokerage'\?slug:null/);
  assert.match(css,/\.laptopScreenPlane\{[^}]*clip-path:var\(--glass-outline\)/);
  assert.match(css,/\.laptopGlass\[data-screen=brokerage\]/);
});
test('the CRM demonstration is accessible and resource-aware',()=>{
  assert.match(src,/new IntersectionObserver/);
  assert.match(src,/!preference.matches&&!document.hidden/);
  assert.match(src,/video.pause\(\)/);
  assert.match(src,/aria-label=\{demoPaused\?'Play product demo':'Pause product demo'\}/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.laptopVideo,\.demoControl\{display:none!important/);
  assert.match(src,/lead pipeline/i);
  assert.match(src,/compactWorkspaceApps/);
  assert.match(css,/\.compactDevice \.compactScreen\{background:#f4f7f2;color:#1a3c2e/);
  const authoring=read('scripts/marketing/realvolt-crm-demo.html');
  assert.match(authoring,/window.renderAt=function/);
  assert.match(authoring,/Follow-up reminder/);
  assert.match(authoring,/Lead pipeline/);
});
