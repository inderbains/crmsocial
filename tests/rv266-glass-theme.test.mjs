import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const theme=read('app/office-theme.tsx');
const appearance=read('app/personal-appearance-156.tsx');
const shared=read('app/workspace-glass-266.css');
const home=read('app/workspace-layout-243.css').split('/* RV265')[1];
const summary=read('app/SmartInbox037.module.css').split('/* RV265')[1];
const presets=new Function(appearance.slice(appearance.indexOf('const originalPresets'),appearance.indexOf('const fields'))+'; return {originalPresets,glassPresets}')();
const apply=new Function('document',stripTypeScriptTypes(theme.slice(theme.indexOf('export const defaultAppearance'),theme.indexOf('export async function loadAppearance')).replace(/^export /gm,''))+'; return {applyAppearance,defaultAppearance}');
test('original nine presets retain exactly the previous colors; seven new glass palettes have unique values',()=>{
 assert.deepEqual(presets.originalPresets,[
  ['Classic Green','#193e32','#da2c00','#e7eddf','#f6f7f2'],
  ['Royal Blue','#194b8c','#194b8c','#e2ebf8','#f4f7fb'],
  ['Midnight','#303b4c','#303b4c','#e0e5ed','#f4f5f7'],
  ['Warm Sand','#795a37','#795a37','#eee4d3','#faf7f2'],
  ['Modern Purple','#63438c','#63438c','#ede5f5','#f8f5fb'],
  ['Ocean Teal','#17666b','#17666b','#deeeee','#f3f8f8'],
  ['Luxury Gold','#292929','#b38b36','#eee7d6','#faf9f5'],
  ['Burgundy','#722f46','#963e5b','#f0e1e6','#fcf6f8'],
  ['Executive Navy','#172c49','#47688e','#e0e7f0','#f3f6fa']
 ]);
 assert.equal(presets.glassPresets.length,7);
 const all=[...presets.originalPresets,...presets.glassPresets];
 assert.equal(new Set(all.map(x=>x[1])).size,16);
 assert.match(appearance,/aria-pressed=\{selected\}/);
 assert.match(appearance,/\.from\('rv_personal_appearance'\)\s*\.upsert/);
});
test('all colors, including reset and custom colors, use the existing account appearance engine',()=>{
 const values=new Map(),classes=new Set();
 const {applyAppearance,defaultAppearance}=apply({documentElement:{style:{setProperty:(k,v)=>values.set(k,v)},classList:{add:c=>classes.add(c)}}});
 for(const [name,primary,accent,panel,bg] of [...presets.originalPresets,...presets.glassPresets]){
   applyAppearance({primary_color:primary,accent_color:accent,panel_color:panel,background_color:bg});
   assert.deepEqual(['--green','--orange','--theme-soft','--bg'].map(k=>values.get(k)),[primary,accent,panel,bg],name);
   assert.ok(classes.has('office-theme'));
 }
 applyAppearance({primary_color:'#ffffff',accent_color:'#010101',panel_color:'#131313',background_color:'#000000'});
 assert.equal(values.get('--primary-ink'),'#13221e');
 assert.equal(values.get('--theme-soft'),'#131313');
 applyAppearance(defaultAppearance);
 assert.equal(values.get('--green'),'#193e32');
 assert.equal(values.get('--theme-soft'),'#e7eddf');
});
test('dashboard and modules share theme tokens and fixed reminder geometry remains intact',()=>{
 assert.match(theme,/import '\.\/workspace-glass-266\.css'/);
 assert.match(shared,/html\.office-theme:has\(main\.rv-app-main\[data-rv-workspace-page\]\) body/);
 assert.match(shared,/\[data-rv-workspace-sidebar\]/);
 assert.match(read('app/realvolt-workspace.tsx'),/data-rv-workspace-sidebar=""/);
 for(const css of [home,summary]){
   assert.doesNotMatch(css,/--(?:green|brand-dark|primary-ink|theme-soft|ink|rv-panel-ink)\s*:/);
   assert.match(css,/var\(--rv-glass-(?:surface|panel)\)/);
 }
 assert.doesNotMatch(summary,/\b(?:backdrop-filter|filter|transform|contain)\s*:/);
 assert.match(read('app/SmartInbox037.module.css'),/\.tabSold,\.tabSold\.active\{border:2px solid #c93333/);
 assert.match(read('app/SmartInbox037.module.css'),/\.personalCard\[data-rv-dashboard-panel\]:not\(\[data-rv-dashboard-active\]\)/);
 assert.doesNotMatch(shared,/\.(?:poster|rv-openhouse-poster|sv-page)\b/);
});

test('launcher retains compact side-by-side cards with white symbols and dark theme-aware app badges',()=>{
 const values=new Map();
 const {applyAppearance}=apply({documentElement:{style:{setProperty:(k,v)=>values.set(k,v)},classList:{add:()=>{}}}});
 const luminance=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[0.2126,0.7152,0.0722][i],0);
 const icons=new Set();
 for(const [name,primary,accent,panel,bg] of [...presets.originalPresets,...presets.glassPresets]){
   applyAppearance({primary_color:primary,accent_color:accent,panel_color:panel,background_color:bg});
   const icon=values.get('--rv-glass-app-icon');
   assert.ok(1.05/(luminance(icon)+0.05)>=4.5,name+' white-symbol contrast');
   if(name==='Classic Green') assert.equal(icon,'#da2c00');
   else if(name==='Luxury Gold') assert.ok(luminance(icon)<luminance(accent));
   else assert.ok(luminance(icon)<luminance(primary),name+' darker theme colour');
   assert.equal(values.get('--rv-module-icon'),accent,'custom accent unchanged');
   icons.add(icon);
 }
 assert.equal(icons.size,16);
 applyAppearance({primary_color:'#ffffff',accent_color:'#eeeeee',background_color:'#ffffff'});
 assert.ok(1.05/(luminance(values.get('--rv-glass-app-icon'))+0.05)>=4.5);
 assert.match(home,/grid-template-columns: 44px minmax\(0,1fr\);\s*grid-template-rows: auto 1fr auto;\s*gap: 4px 13px;\s*min-height: 155px;/);
 assert.match(home,/\.module-card h2 \{\s*grid-column: 2;\s*grid-row: 1;/);
 assert.match(home,/\.module-card p \{\s*grid-column: 2;\s*grid-row: 2;/);
 assert.match(home,/\.module-card \.module-icon\s*\{[^}]*width: 44px;[^}]*background: var\(--rv-glass-app-icon,#da2c00\);[^}]*color: #fff;/);
 assert.match(shared,/:is\(\.module-icon,\.bo-module-icon\)\s*\{[^}]*background: var\(--rv-glass-app-icon,#da2c00\);[^}]*color: #fff;/);
 assert.doesNotMatch(read('app/workspace-home.tsx'),/AVAILABLE/);
});
