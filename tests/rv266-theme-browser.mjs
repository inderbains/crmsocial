import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire,stripTypeScriptTypes} from 'node:module';
const require=createRequire(import.meta.url);
const theme=readFileSync('app/office-theme.tsx','utf8');
const appearanceSource=stripTypeScriptTypes(theme.slice(theme.indexOf('export const defaultAppearance'),theme.indexOf('export async function loadAppearance')).replace(/^export /gm,''))+'; return applyAppearance';
const {chromium}=require(process.env.RV214_PLAYWRIGHT_PATH || 'playwright-core');
const browser=await chromium.launch({headless:true,...(process.env.RV214_CHROME ? {executablePath:process.env.RV214_CHROME}:{}),args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:1280,height:900}});
 const css=['globals.css','workspace-theme-157.css','workspace-theme-158.css','workspace-glass-266.css','workspace-layout-243.css','SmartInbox037.module.css','Office036.module.css'].map(file=>readFileSync('app/'+file,'utf8').replace(/^\s*@import[^\n]*$/gm,'').replace(/:global\(([^)]*)\)/g,'$1')).join('\n')+'\n'+readFileSync('components/rv-brand/RealVoltFooter.module.css','utf8');
 await page.setContent('<html class="office-theme"><body><aside data-rv-workspace-sidebar><nav><button class="active">Dashboard</button></nav></aside><main data-rv-workspace-page="home" class="rv-app-main rv-workspace-launcher"><header class="rv-app-header"><div class="rv-header-start"><button class="rv-app-brand" aria-label="My workspace"><span style="width:30px;height:30px;background:#da2c00;border-radius:8px;display:inline-block;margin-right:8px"></span><strong>realvolt.</strong></button></div><div class="rv-header-actions"><div class="rv-header-brokerage"><span>Orange Realty</span></div><div class="rv-header-account"><button class="rv-profile-trigger" aria-label="Account menu"><span class="rv-header-avatar">IB</span>⌄</button></div></div></header><section data-rv-workspace-home><div class="personalCard" data-rv-dashboard-panel data-rv-dashboard-active><div class="personalMain"><div class="personalLeft"><p class="eyebrow">YOUR PERSONAL WORKSPACE</p><button class="quoteDisplay">Consistency creates results.</button><div class="goalHeader">Monthly sales goal</div><div class="goalNumbers"><strong>5</strong><span>of 5 firm sales</span></div><div class="goalTrack"><div class="goalFill" style="width:100%"></div></div><p class="goalMessage">Monthly goal achieved!</p></div><div class="personalRight"><div class="inbox"><div class="inboxHeader"><div class="tabs"><button class="tab active"><span>Notifications</span><span class="count">10</span><span class="tabUnread"></span></button><button class="tab">Upcoming Dates</button><button class="tab">Reminder Dates<span class="count">14</span></button></div><div class="personalTopButton"><button class="btn primary">+ Add reminder</button></div></div><div class="results" tabindex="0" role="region" aria-label="Agent workspace updates list"></div></div></div></div><button class="tabSold" style="position:absolute;left:0;top:0;visibility:hidden">Sold</button><div class="reminderOverlay" style="display:none"><div class="reminderModal">Reminder</div></div></div><div class="hub-grid"><button class="module-card"><div class="module-top"><span class="module-icon">CRM</span></div><h2>CRM</h2><p>Contacts and pipeline</p><span class="module-open">Open</span></button></div></section><div class="panel"><button class="btn primary">Save</button><div class="poster dark">Artwork</div></div><div class="finance">Finance</div><div class="officeCard">Office</div><div class="bo-module-card"><span class="bo-module-icon">BO</span></div><div class="rv-workspace-footer-slot no-print"><footer class="workspaceFooter" aria-label="Workspace footer"><span>© 2026 RealVolt. All rights reserved.</span><nav aria-label="Workspace help and legal"><button>Getting Started</button><button>Help Desk</button><a href="/help/">Help Centre</a><a href="/help/#contact">Support</a><a href="/help/#privacy">Privacy</a><a href="/help/#terms">Terms</a></nav></footer></div></main></body></html>');
 await page.addStyleTag({content:css});
 await page.emulateMedia({reducedMotion:'reduce'});
 const colors=async (primary,accent,panel,bg)=>page.evaluate(async ({primary,accent,panel,bg,appearanceSource})=>{
   const applyAppearance=new Function(appearanceSource)();
   applyAppearance({primary_color:primary,accent_color:accent,panel_color:panel,background_color:bg});
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const style=(selector,property)=>getComputedStyle(document.querySelector(selector))[property];
   return {body:style('body','backgroundImage'),tile:style('.module-card','backgroundImage'),summary:style('.personalCard','backgroundImage'),header:style('.rv-app-header','borderBottomColor'),headerBackground:style('.rv-app-header','backgroundImage'),headerShadow:style('.rv-app-header','boxShadow'),headerRadius:style('.rv-app-header','borderRadius'),headerBorder:style('.rv-app-header','borderTopWidth'),footer:style('.workspaceFooter','borderTopColor'),sidebar:style('aside','backgroundImage'),finance:style('.finance','backgroundImage'),office:style('.officeCard','backgroundImage'),button:style('.btn.primary','backgroundColor'),sold:style('.tabSold','color'),art:style('.poster.dark','backgroundColor'),icon:style('.module-icon','backgroundColor'),iconText:style('.module-icon','color'),officeIcon:style('.bo-module-icon','backgroundColor')};
 },{primary,accent,panel,bg,appearanceSource});
 const green=await colors('#193e32','#da2c00','#e7eddf','#f6f7f2');
 assert.equal(green.icon,'rgb(218, 44, 0)');
 assert.equal(green.iconText,'rgb(255, 255, 255)');
 assert.equal(green.officeIcon,green.icon);
 const silver=await colors('#303947','#586579','#e9edf3','#f6f7fa');
 const blue=await colors('#245884','#487eaf','#dbeaf7','#f2f7fc');
 const rose=await colors('#875066','#b67187','#f4e0e8','#fff6f9');
 for(const key of ['body','tile','summary','header','footer','sidebar','finance','office','button','icon','officeIcon']){
   assert.notEqual(silver[key],blue[key],key+' should change with the selected palette');
   assert.notEqual(blue[key],rose[key],key+' should change with the selected palette');
 }
 assert.equal(silver.button,'rgb(48, 57, 71)');
 assert.equal(blue.button,'rgb(36, 88, 132)');
 assert.equal(rose.button,'rgb(135, 80, 102)');
 assert.equal(silver.icon,'rgb(41, 49, 61)');
 assert.equal(blue.icon,'rgb(30, 75, 113)');
 assert.equal(rose.icon,'rgb(116, 68, 87)');
 for(const palette of [silver,blue,rose]) {
   assert.equal(palette.iconText,'rgb(255, 255, 255)');
   assert.equal(palette.officeIcon,palette.icon);
   assert.equal(palette.headerBackground,'none');
   assert.equal(palette.headerShadow,'none');
   assert.equal(palette.headerRadius,'0px');
   assert.equal(palette.headerBorder,'0px');
 }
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
  const icon=await page.locator('.module-icon').boundingBox(), title=await page.locator('.module-card h2').boundingBox(), desc=await page.locator('.module-card p').boundingBox(), action=await page.locator('.module-open').boundingBox();
  assert.equal(icon.width,44);
  assert.ok(title.x>=icon.x+icon.width && title.y<icon.y+icon.height,'Icon and title must sit side by side');
  assert.ok(desc.x>=icon.x+icon.width && desc.y>=title.y+title.height && action.y>=Math.max(icon.y+icon.height,desc.y+desc.height),'Description stays beside the icon and action spans the bottom');
  const card=await page.locator('.module-card').boundingBox();
  assert.ok(card.height<224,'Restore compact card height for short content');
 }

 await page.evaluate(()=>document.querySelector('.reminderOverlay').style.display='none');
 // Exercise the actual CSS with representative dashboard markup and all loaded rows,
 // including the largest existing notification fetch. Never grow the card to fit rows.
 for(const width of [390,820,1024,1280,1600]){
  await page.setViewportSize({width,height:900});
  let expectedHeight;
  for(const count of [0,1,3,10,100]){
   const geometry=await page.evaluate(count=>{
    const list=document.querySelector('.results');
    list.innerHTML=count?Array.from({length:count},(_,i)=>'<button class="item unread"><span class="dot"></span><span class="itemText"><strong>SignVolt · Notification '+(i+1)+'</strong><small>Document update · Dec 27</small></span><span class="chevron">›</span></button>').join(''):'<p class="empty">You are all caught up.</p>';
    list.scrollTop=0;
    const rect=list.getBoundingClientRect();
    const rows=Array.from(list.querySelectorAll('.item'),el=>el.getBoundingClientRect());
    const displayed=rows.filter(r=>r.top>=rect.top-0.5&&r.bottom<=rect.bottom+0.5).length;
    const height=document.querySelector('.personalCard').getBoundingClientRect().height;
    const scrollHeight=list.scrollHeight;
    list.scrollTop=list.scrollHeight;
    const last=list.querySelector('.item:last-child')?.getBoundingClientRect();
    return {height,viewport:list.clientHeight,scrollHeight,displayed,rowHeight:rows[0]?.height,scrollbar:getComputedStyle(list).scrollbarWidth,scrollTop:list.scrollTop,lastVisible:!last||(last.top>=rect.top-0.5&&last.bottom<=rect.bottom+0.5)};
   },count);
   expectedHeight??=geometry.height;
   assert.equal(geometry.height,expectedHeight,`Dashboard height must not depend on notification count at ${width}px`);
   assert.equal(geometry.viewport,132);
   assert.equal(geometry.displayed,Math.min(3,count),'First three rows fully visible without clipping');
   if(count)assert.equal(geometry.rowHeight,44);
   assert.equal(geometry.scrollbar,'thin');
   assert.equal(geometry.scrollHeight,Math.max(132,count*44));
   assert.ok(geometry.lastVisible,'Last item is reachable in the internal scrolling list');
   if(count>3)assert.ok(geometry.scrollTop>0);
  }
  if(width>=1280){
   const left=await page.locator('.personalLeft').boundingBox(),right=await page.locator('.inboxHeader').boundingBox(),add=await page.locator('.personalTopButton').boundingBox(),tabs=await page.locator('.tabs').boundingBox();
   assert.ok(Math.abs(left.y-right.y)<=4,'Both columns start at the same height');
   assert.ok(add.x>=tabs.x+tabs.width-0.5 && Math.abs((add.y+add.height/2)-(tabs.y+tabs.height/2))<=4,'Reminder action aligns beside the tabs on wide screens: '+JSON.stringify({width,add,tabs}));
  }
 }
 // Check shared footer and flat header on short and long pages with and without a sidebar.
 for(const mode of ['home','module']){
  await page.evaluate(mode=>{
    const main=document.querySelector('main');
    main.setAttribute('data-rv-workspace-page',mode);
    main.classList.toggle('rv-app-main-full',mode==='home');
    main.classList.toggle('rv-workspace-launcher',mode==='home');
    document.querySelector('aside').style.display=mode==='home'?'none':'';
    for(const child of main.children)
      if(!child.matches('.rv-app-header,.rv-workspace-footer-slot'))child.style.display='none';
  },mode);
  for(const width of [320,390,820,1280]){
   await page.setViewportSize({width,height:900});
   const short=await page.evaluate(()=>{
    const main=document.querySelector('main'),footer=document.querySelector('.rv-workspace-footer-slot'),header=document.querySelector('.rv-app-header');
    const inner=footer.querySelector('footer');
    const bounds=main.getBoundingClientRect(),slot=footer.getBoundingClientRect();
    return {height:bounds.height,bottomGap:bounds.bottom-slot.bottom-parseFloat(getComputedStyle(main).paddingBottom),
      footerFits:inner.scrollWidth<=inner.clientWidth+1,headerFits:header.scrollWidth<=header.clientWidth+1,
      position:getComputedStyle(footer).position,headerRadius:getComputedStyle(header).borderRadius};
   });
   assert.ok(short.height>=899,JSON.stringify({width,mode,short}));
   assert.ok(Math.abs(short.bottomGap)<=2,JSON.stringify({width,mode,short}));
   assert.ok(short.footerFits && short.headerFits,JSON.stringify({width,mode,short}));
   assert.equal(short.position,'static');
   assert.equal(short.headerRadius,'0px');
  }
  const long=await page.evaluate(()=>{
   const panel=document.querySelector('.panel');panel.style.display='block';panel.style.minHeight='1100px';
   const footer=document.querySelector('.rv-workspace-footer-slot');
   const result={panelBottom:panel.getBoundingClientRect().bottom,footerTop:footer.getBoundingClientRect().top};
   panel.style.display='none';return result;
  });
  assert.ok(long.footerTop>=long.panelBottom,'Footer must follow long content without overlaying it');
 }
 await page.emulateMedia({media:'print'});
 assert.equal(await page.locator('.rv-workspace-footer-slot').evaluate(el=>getComputedStyle(el).display),'none');
 console.log('Glass theme browser checks passed: palette switching, module chrome, status/artwork isolation, modal and responsive grid.');
}finally{await browser.close();}
