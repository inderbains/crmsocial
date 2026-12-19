// Disposable browser smoke test with a fake public signing service and synthetic PDFs.
// No production accounts, tokens, documents, or network requests are used.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {PDFDocument,StandardFonts} from 'pdf-lib';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.RV214_PLAYWRIGHT_PATH||'playwright-core');
const browser=await chromium.launch({executablePath:process.env.RV214_CHROME||undefined,headless:true,args:['--no-sandbox']});
const source=await PDFDocument.create(),font=await source.embedFont(StandardFonts.Helvetica);
for(let i=1;i<=2;i++){const p=source.addPage([612,792]);p.drawText('Example document - page '+i,{x:42,y:720,size:18,font})}
const pdf=Buffer.from(await source.save()),origin='https://signvolt-test.example.test';
const fields=[
 {id:'sig',kind:'signature',page:1,x:.12,y:.6,w:.22,h:.045,required:true,recipient_id:'r'},
 {id:'initial',kind:'initials',page:2,x:.73,y:.55,w:.045,h:.035,required:true,recipient_id:'r'}
];
const responseHeaders={'access-control-allow-origin':'*','access-control-allow-methods':'POST, GET, OPTIONS','access-control-allow-headers':'*','cache-control':'no-store'};
try{
 for(const width of [320,390]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  let signed=false,submissions=0;
  await context.route(origin+'/**',async route=>{
   const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:responseHeaders});
   if(req.url().endsWith('.pdf'))return route.fulfill({status:200,contentType:'application/pdf',headers:responseHeaders,body:pdf});
   const body=req.postDataJSON();
   let data={};
   switch(body.action){
    case 'open_link':data={session:'b'.repeat(64)};break;
    case 'load':data={title:'Sample mobile signing request',sender:'agent@example.test',recipient:{id:'r',name:'Alex Client',email:'client@example.test',status:signed?'Signed':'Viewed'},fields,consent:'I agree to use electronic records and signatures.',url:origin+'/sample.pdf',certificate:signed?origin+'/certificate.pdf':null,status:signed?'Completed':'Sent'};break;
    case 'document_opened':data={recorded:true};break;
    case 'submit':assert.equal(body.consent,true);assert.ok(body.values.sig?.startsWith('data:image/png'));assert.ok(body.values.initial?.startsWith('data:image/png'));assert.equal(body.legal_name,'Alex Client');submissions++;signed=true;data={status:'Completed',recorded:true};break;
    default:return route.fulfill({status:400,contentType:'application/json',headers:responseHeaders,body:JSON.stringify({error:'Unexpected test action'})});
   }
   return route.fulfill({status:200,contentType:'application/json',headers:responseHeaders,body:JSON.stringify(data)});
  });
  const page=await context.newPage();
  page.on('console',msg=>{if(msg.type()==='error'||msg.type()==='warning')console.log('Browser '+msg.type()+': '+msg.text())});
  page.on('pageerror',err=>console.log('Browser exception: '+err.message));
  await page.goto('http://127.0.0.1:3099/sign/#token='+'a'.repeat(64),{waitUntil:'domcontentloaded'});
  await page.locator('.sv214-page[data-render-ready=true]').waitFor({timeout:45000});
  const metrics=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,toolbar:document.querySelector('.sv214-viewer-tools').clientWidth,toolbarScroll:document.querySelector('.sv214-viewer-tools').scrollWidth}));
  assert.ok(metrics.scroll<=width+1,JSON.stringify(metrics));assert.ok(metrics.toolbarScroll<=metrics.toolbar+1,JSON.stringify(metrics));
  const actions=page.locator('.sv214-actionbar');
  await actions.getByRole('button',{name:'Next required field'}).tap();
  await actions.getByRole('button',{name:'Sign here'}).tap();
  const pad=page.getByRole('dialog');await pad.getByRole('button',{name:'Draw',exact:true}).tap();
  const canvas=pad.locator('canvas');await canvas.scrollIntoViewIfNeeded();const b=await canvas.boundingBox();
  const cdp=await context.newCDPSession(page);
  const point=(x,y)=>({x:Math.round(b.x+b.width*x),y:Math.round(b.y+b.height*y)});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point(.2,.4)]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(.36,.7)]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point(.65,.3)]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
  // The touch gesture above uses a dedicated CDP session; a normal click then
  // verifies the semantic adoption button without mixing touch injectors.
  await pad.getByRole('button',{name:'Adopt signature'}).click();
  try{await pad.waitFor({state:'hidden',timeout:7000});await page.locator('.sv214-page[data-render-ready=true] canvas[aria-label="PDF page 2"]').waitFor({timeout:20000});}catch(e){console.log('After signature adoption:',await page.locator('body').innerText());console.log('PDF state',await page.locator('.sv214-page').count()?await page.locator('.sv214-page').evaluate(el=>({ready:el.dataset.renderReady,label:el.querySelector('canvas')?.getAttribute('aria-label'),width:el.style.width})):null);throw e}
  await actions.getByRole('button',{name:'Initial here'}).click();
  await pad.getByRole('button',{name:'Adopt initials'}).click();
  assert.equal(submissions,0);
  await actions.getByRole('button',{name:'Review & finish'}).click();
  const finish=page.getByRole('button',{name:'Finish signing',exact:true});
  assert.equal(await finish.isDisabled(),true);
  await page.locator('#sv214-consent').check();
  await finish.click();await page.getByText('Your signature is recorded.',{exact:true}).waitFor();
  assert.equal(submissions,1);assert.equal(await page.getByRole('button',{name:'Activity certificate'}).isVisible(),true);
  console.log('Mobile browser signing complete at '+width+'px');
  await context.close();
 }
}finally{await browser.close()}
