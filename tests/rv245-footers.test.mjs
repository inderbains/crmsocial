import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {realVoltSupportEmail,realVoltSupportLink} from '../lib/realvolt-public-contact.ts';
import {technologyProducts} from '../components/rv-marketing/technology-content.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const footer=read('components/rv-brand/RealVoltFooter.tsx');
const css=read('components/rv-brand/RealVoltFooter.module.css');
const landing=read('components/rv-marketing/MarketingLanding.tsx');
const detail=read('components/rv-marketing/TechnologyShowcase.tsx');
const workspace=read('app/realvolt-workspace.tsx');
const help=read('app/help/page.tsx');

test('public footer appears on public marketing and detail pages, not login-only screens',()=>{
  assert.match(landing,/<RealVoltFooter variant="public"\/>/);
  assert.ok(landing.indexOf('if (loginOnly) return') < landing.indexOf('<RealVoltFooter'));
  assert.match(landing,/id="top"/);
  assert.match(detail,/id="top" data-rv-scroll-root/);
  assert.match(detail,/<RealVoltFooter variant="public"\/>/);
  assert.match(help,/<RealVoltFooter variant="public"\/>/);
  assert.match(help,/id="top"/);
  assert.match(footer,/href="#top"/);
});

test('one workspace footer is shared by the home dashboard and every signed-in module',()=>{
  assert.match(workspace,/const onHome=page==='My workspace'/);
  assert.match(workspace,/<div className="rv-workspace-footer-slot no-print"><LaunchExperience[^\n]*\/><\/div>\s*<\/main>/);
  assert.equal((workspace.match(/<LaunchExperience\b/g)||[]).length,1);
  assert.doesNotMatch(workspace,/launchExperience=\{<LaunchExperience/);
  const launch=read('app/launch-experience-250.tsx');
  assert.equal((launch.match(/<RealVoltFooter variant="workspace"/g)||[]).length,1);
  assert.doesNotMatch(workspace,/<RealVoltFooter/);
  const layout=read('app/workspace-layout-243.css');
  assert.match(layout,/main\.rv-app-main\[data-rv-workspace-page\] > \.rv-workspace-footer-slot\s*\{[^}]*margin-top: auto/);
  assert.match(layout,/main\.rv-app-main\[data-rv-workspace-page\] > \.rv-app-header\s*\{[^}]*background: transparent;[^}]*border-radius: 0;[^}]*box-shadow: none/);
  assert.match(footer,/target="_blank" rel="noopener noreferrer"/);
  assert.match(footer,/aria-label=\{link.label\+' \(opens in a new tab\)'\}/);
});

test('all product, site anchor and help destinations correspond to existing pages or sections',()=>{
  for(const product of technologyProducts) assert.ok(footer.includes('/technology/'+product.slug+'/'),product.slug);
  assert.match(detail,/id="platform"/);
  for(const id of ['solutions','pricing']) assert.match(landing,new RegExp('id="'+id+'"'));
  for(const id of ['contact','privacy','terms','cookies']){
    assert.ok(footer.includes('/help/#'+id));
    assert.match(help,new RegExp('id="'+id+'"'));
  }
  assert.match(footer,/href="\/"/);
  assert.ok(footer.includes("href:'/login/'"));
});

test('owner-approved public support address is used without automatically sending any email',()=>{
  assert.equal(realVoltSupportEmail,'info@realvolt.ca');
  assert.equal(realVoltSupportLink('RealVolt privacy policy request'),'mailto:info@realvolt.ca?subject=RealVolt%20privacy%20policy%20request');
  assert.match(footer,/realVoltSupportLink\('RealVolt support request'\)/);
  for(const subject of ['RealVolt support request','RealVolt privacy policy request','RealVolt terms of service request','RealVolt cookie information request']) assert.ok(help.includes("realVoltSupportLink('"+subject+"')"));
  assert.doesNotMatch(help,/fetch\(|getSupabase|sendEmail|service_role/i);
  assert.match(help,/Privacy Policy has not yet been published/);
  assert.match(help,/Terms of Service have not yet been published/);
  assert.match(help,/cookie information has not yet been published/);
});

test('public footer remains dark and workspace footer follows the active theme without fixed positioning',()=>{
  assert.match(css,/\.publicFooter\s*\{[^}]*background: #162f27/);
  assert.match(css,/\.workspaceFooter\s*\{[^}]*var\(--rv-ui-line/);
  assert.match(css,/\.workspaceFooter\s*\{[^}]*var\(--rv-ui-muted/);
  assert.match(css,/\.workspaceFooter a\s*\{[^}]*var\(--rv-ui-text/);
  assert.match(css,/@media \(max-width: 850px\)/);
  assert.match(css,/@media \(max-width: 360px\)/);
  assert.doesNotMatch(css,/position\s*:\s*(?:fixed|sticky)/);
});
