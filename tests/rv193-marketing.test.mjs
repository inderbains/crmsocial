import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {technologyProducts} from '../components/rv-marketing/technology-content.ts';
const read=path=>readFileSync(path,'utf8');
test('public landing connects each technology to an independently routable page',()=>{
 const landing=read('components/rv-marketing/MarketingLanding.tsx');
 const showcase=read('components/rv-marketing/TechnologyShowcase.tsx');
 const route=read('app/technology/[product]/page.tsx');
 assert.equal(technologyProducts.length,5);
 assert.equal(new Set(technologyProducts.map(p=>p.slug)).size,technologyProducts.length);
 assert.ok(technologyProducts.every(p=>p.benefits.length>=3 && ['agent','brokerage'].includes(p.plan)));
 assert.match(landing,/<HomepageShowcase\/>/);
 assert.match(showcase,/href=\{'\/technology\/'\+product.slug\+'\/'\}/);
 assert.match(route,/generateStaticParams/);
 assert.match(route,/if\(!product\)notFound\(\)/);
});
test('scroll scales visuals in both directions without taking over input',()=>{
 const showcase=read('components/rv-marketing/TechnologyShowcase.tsx');
 const css=read('components/rv-marketing/TechnologyShowcase.module.css');
 assert.match(showcase,/0\.84 \+ eased \* \.19/);
 assert.match(showcase,/requestAnimationFrame/);
 assert.match(showcase,/addEventListener\('scroll',\s*schedule,\s*\{passive:true\}\)/);
 assert.match(showcase,/removeEventListener\('scroll'/);
 assert.match(showcase,/prefers-reduced-motion: reduce/);
 assert.match(css,/scale\(var\(--rv-scale\)\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.doesNotMatch(showcase,/preventDefault\(|scrollTo\(/);
});
test('new marketing images are local WebP files; existing registration stays canonical',()=>{
 for(const name of ['realvolt-hero-light.webp','realvolt-listing-demo.webp']){
   const data=readFileSync('public/'+name);
   assert.equal(data.subarray(0,4).toString(),'RIFF');
   assert.equal(data.subarray(8,12).toString(),'WEBP');
   assert.ok(data.length<500_000);
 }
 const landing=read('components/rv-marketing/MarketingLanding.tsx');
 assert.match(landing,/window.location.assign\('\/register\/\?plan='/);
 assert.match(landing,/window.location.assign\('\/login\/'\)/);
});
