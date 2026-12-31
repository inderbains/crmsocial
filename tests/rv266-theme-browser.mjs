import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.RV214_PLAYWRIGHT_PATH || 'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.RV214_CHROME ? {executablePath:process.env.RV214_CHROME}:{}),args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const css=['globals.css','workspace-theme-157.css','workspace-theme-158.css','workspace-glass-266.css','workspace-layout-243.css','SmartInbox037.module.css','Office036.module.css'].map(file=>readFileSync('app/'+file,'utf8').replace(/^\s*@import[^\n]*$/gm,'').replace(/:global\(([^)]*)\)/g,'$1')).join('\n');
 await page.setContent('<html class="office-theme"><body><aside data-rv-workspace-sidebar><nav><button class="active">Dashboard</button></nav></aside><main data-rv-workspace-page="home" class="rv-app-main rv-workspace-launcher"><header class="rv-app-header">RealVolt</header><section data-rv-workspace-home><div class="personalCard" data-rv-dashboard-panel data-rv-dashboard-active><div class="goalTrack"><div class="goalFill"></div></div><button class="tabSold">Sold</button><div class="reminderOverlay" style="display:none"><div class="reminderModal">Reminder</div></div></div><div class="hub-grid"><button class="module-card"><span class="module-icon">CRM</span><h2>CRM</h2><span class="module-open">Open</span></button></div></section><div class="panel"><button class="btn primary">Save</button><div class="poster dark">Artwork</div></div><div class="finance">Finance</div><div class="officeCard">Office</div></main></body></html>');
 await page.addStyleTag({content:css});
 await page.emulateMedia({reducedMotion:'reduce'});
 const colors=async (primary,accent,panel,bg)=>page.evaluate(async ({primary,accent,panel,bg})=>{
   const root=document.documentElement;
   for(const [key,val] of Object.entries({'--green':primary,'--orange':accent,'--theme-soft':panel,'--bg':bg,'--primary-ink':'#fff'}))root.style.setProperty(key,val);
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const style=(selector,property)=>getComputedStyle(document.querySelector(selector))[property];
   return {body:style('body','backgroundImage'),tile:style('.module-card','backgroundImage'),summary:style('.personalCard','backgroundImage'),header:style('.rv-app-header','backgroundImage'),sidebar:style('aside','backgroundImage'),finance:style('.finance','backgroundImage'),office:style('.officeCard','backgroundImage'),button:style('.btn.primary','backgroundColor'),sold:style('.tabSold','color'),art:style('.poster.dark','backgroundColor')};
 },{primary,accent,panel,bg});
 const silver=await colors('#303947','#586579','#e9edf3','#f6f7fa');
 const blue=await colors('#245884','#487eaf','#dbeaf7','#f2f7fc');
 const rose=await colors('#875066','#b67187','#f4e0e8','#fff6f9');
 for(const key of ['body','tile','summary','header','sidebar','finance','office','button']){
   assert.notEqual(silver[key],blue[key],key+' should change with the selected palette');
   assert.notEqual(blue[key],rose[key],key+' should change with the selected palette');
 }
 assert.equal(silver.button,'rgb(48, 57, 71)');
 assert.equal(blue.button,'rgb(36, 88, 132)');
 assert.equal(rose.button,'rgb(135, 80, 102)');
 assert.equal(silver.sold,rose.sold);
 assert.equal(silver.art,rose.art);
 await page.evaluate(()=>document.querySelector('main').setAttribute('data-rv-workspace-page','module'));
 const module=await colors('#875066','#b67187','#f4e0e8','#fff6f9');
 assert.equal(module.header,rose.header);
 assert.equal(module.finance,rose.finance);
 await page.evaluate(()=>{document.querySelector('main').setAttribute('data-rv-workspace-page','home');document.querySelector('.reminderOverlay').style.display='flex'});
 const overlay=await page.locator('.reminderOverlay').boundingBox();
 assert.deepEqual(overlay,{x:0,y:0,width:1280,height:900});
 for(const width of [390,820,1280]){
  await page.setViewportSize({width,height:900});
  const columns=await page.locator('.hub-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(columns,width<=600?1:width<=940?2:3);
 }
 console.log('Glass theme browser checks passed: palette switching, module chrome, status/artwork isolation, modal and responsive grid.');
}finally{await browser.close();}
