// Release smoke: public surfaces only, isolated local server, real browser and no external requests.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.RV214_PLAYWRIGHT_PATH||'playwright-core');
const origin='http://127.0.0.1:3099';
const browser=await chromium.launch({executablePath:process.env.RV214_CHROME||undefined,headless:true,args:['--no-sandbox']});
const footerSelector='footer[aria-label="RealVolt footer"]';
async function checkFooter(page,width,expectedBackground="rgb(22, 47, 39)"){
 const footer=page.locator(footerSelector);
 await footer.waitFor({timeout:30000});
 assert.equal(await footer.count(),1);
 assert.equal(await footer.locator('nav').count(),3);
 assert.equal(await footer.getByRole('link',{name:'info@realvolt.ca',exact:true}).getAttribute('href'),'mailto:info@realvolt.ca?subject=RealVolt%20support%20request');
 assert.equal(await footer.getByRole('link',{name:'Back to top'}).getAttribute('href'),'#top');
 const metrics=await footer.evaluate(el=>({width:el.clientWidth,scroll:el.scrollWidth,rect:el.getBoundingClientRect().width,viewport:innerWidth,background:getComputedStyle(el).backgroundColor}));
 assert.ok(metrics.rect<=width+1&&metrics.scroll<=metrics.width+1,JSON.stringify(metrics));
 assert.equal(metrics.background,expectedBackground);
 return footer;
}
try{
 for(const width of [320,390,1440]){
  const context=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,deviceScaleFactor:1});
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const response=await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  assert.equal(response.status(),200);
  const footer=await checkFooter(page,width,'rgb(37, 42, 52)');
  const heroHeading=page.locator('[data-rv-public-home] h1');
  assert.equal(await heroHeading.count(),1);
  assert.equal(await heroHeading.evaluate(el=>getComputedStyle(el).color),'rgb(37, 42, 52)');
  assert.equal(await heroHeading.locator('em').evaluate(el=>getComputedStyle(el).display),'block');
  await footer.getByRole('link',{name:'Help Centre',exact:true}).click();
  await page.waitForURL(origin+'/help/');
  await page.getByRole('heading',{name:'Help & information',exact:true}).waitFor();
  await page.getByRole('heading',{name:'Contact Support',exact:true}).waitFor();
  assert.equal(await page.locator('main a[href^="mailto:info@realvolt.ca"]').count(),4);
  await page.locator('main #privacy').getByText('An approved platform Privacy Policy has not yet been published on this website.',{exact:true}).waitFor();
  await page.locator('main #terms').getByText('Approved platform Terms of Service have not yet been published on this website. This page does not replace any agreement you have already accepted.',{exact:true}).waitFor();
  assert.equal((await page.goto(origin+'/technology/crm/',{waitUntil:'domcontentloaded'})).status(),200);
  await checkFooter(page,width);
  assert.deepEqual(errors,[],errors.join('\n'));
  console.log('Public launch smoke passed at '+width+'px');
  await context.close();
 }
}finally{await browser.close()}
