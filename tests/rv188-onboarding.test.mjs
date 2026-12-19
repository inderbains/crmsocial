import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as pdf from 'pdf-lib';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function load(path,deps={},env={}){const exports={};const js=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(js,{exports,Buffer,Date,Uint8Array,ArrayBuffer,TextDecoder,URL,AbortSignal,fetch,process:{env},require:id=>{if(!(id in deps))throw Error('Unexpected import '+id);return deps[id]}});return exports;}
const brand={name:'Orange & Co <Office>',color:'#236734',logo:Buffer.from([137,80,78,71,13,10,26,10]).toString('base64'),mime:'image/png'};
const {renderOnboarding}=load('lib/rv-onboarding-brand-188.ts');
test('branded email embeds the selected logo, escapes brokerage name and includes secure CTA',()=>{
 const m=renderOnboarding(brand,'A <Agent>','invite','https://clerk.realvolt.ca/invite?x=1&y=2');
 assert.match(m.html,/cid:rv-brokerage-logo/);assert.match(m.html,/Orange &amp; Co &lt;Office&gt;/);assert.doesNotMatch(m.html,/<Office>/);
 assert.match(m.html,/Review &amp; accept invitation/);assert.match(m.text,/https:\/\/clerk.realvolt.ca\/invite\?x=1&y=2/);
 assert.equal(m.attachments[0].content_id,'rv-brokerage-logo');assert.match(m.subject,/Orange & Co/);
 assert.throws(()=>renderOnboarding(brand,'Agent','welcome','https://realvolt.ca/login/'),/attachment required/);
});
test('onboarding HTML uses readable fallback labels with the original exact destination and plain-text URL',()=>{
 const cases=[['invite','https://clerk.realvolt.ca/v1/tickets/accept?ticket='+ 'X'.repeat(1500)+'&other=1','Open invitation here',undefined],['welcome','https://realvolt.ca/login/','Open your workspace here','agreement.pdf']];
 for(const [kind,url,label,attachment] of cases){
  const m=renderOnboarding(brand,'Agent',kind,url,attachment);
  const links=[...m.html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]*)<\/a>/g)];
  assert.equal(links.length,2);
  assert.equal(links[0][1],url.replaceAll('&','&amp;'));
  assert.equal(links[1][1],links[0][1]);
  assert.equal(links[1][2],label);
  assert.doesNotMatch(m.html,/>https?:\/\//);
  assert.ok(m.text.includes(url));
  if(kind==='welcome')assert.ok(m.html.includes('agreement.pdf'));
 }
});
test('authoritative accepted receipt generates a real PDF, and exact UTF-8 for unsupported characters',async()=>{
 const exports={};const js=ts.transpileModule(read('lib/rv-agreement-pdf-188.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 // pdf-lib validates Date, Array and typed array instances in its own realm.
 new Function('exports','require',js)(exports,id=>{assert.equal(id,'pdf-lib');return pdf});
 const {agreementAttachment}=exports;
 const a={id:'10000000-0000-4000-8000-000000000001',version:2,document_text:'ORIGINAL AGREEMENT\nAgent 80%; brokerage 20%.',published_at:'2026-12-17T00:00:00Z',acceptance:{signer_name:'Agent A',signer_email:'agent@example.test',accepted_at:'2026-12-17T00:01:00Z',consent:'I agree.'}};
 const file=await agreementAttachment(a);assert.match(file.filename,/\.pdf$/);const loaded=await pdf.PDFDocument.load(Buffer.from(file.content,'base64'));assert.ok(loaded.getPageCount()>0);
 const unicode=await agreementAttachment({...a,document_text:'ਵਪਾਰਕ ਸਮਝੌਤਾ'});
 assert.match(unicode.filename,/\.txt$/);assert.match(Buffer.from(unicode.content,'base64').toString('utf8'),/ਵਪਾਰਕ ਸਮਝੌਤਾ/);
});
test('transport supports inline CID and exact UTF-8 receipt with existing safe attachment limits',async()=>{
 const {deliverResend}=load('lib/rv-resend-server.ts');
 let sent;const m=renderOnboarding(brand,'Agent','welcome','https://realvolt.ca/login/','agreement.txt');
 const result=await deliverResend({from:'notifications@realvolt.ca',name:'Orange Realty',to:'agent@example.test',subject:m.subject,text:m.text,html:m.html,attachments:[...m.attachments,{filename:'agreement.txt',content:Buffer.from('Exact agreement','utf8').toString('base64')}],idempotencyKey:'rv188/welcome/test'},'re_test',async(_,opts)=>{sent=JSON.parse(opts.body);return {ok:true,status:200,json:async()=>({id:'provider-test'})}});
 assert.equal(result.status,'accepted');assert.equal(sent.attachments[0].content_id,'rv-brokerage-logo');assert.equal(sent.attachments[1].filename,'agreement.txt');
});
test('browser never supplies email recipient, document or sender; welcome is dispatched only after successful acceptance',()=>{
 const s=read('lib/rv-onboarding-client-188.ts');assert.match(s,/JSON.stringify\(\{offerId\}\)/);assert.doesNotMatch(s,/recipient:|attachment:|sender:/);
 for(const path of ['app/clerk-sso/sso-client.tsx','app/accept-invitation/page.tsx']){const code=read(path);assert.ok(code.indexOf('p_agreed:agree')<code.lastIndexOf('await dispatchWelcome('));}
 const worker=read('app/api/rv-mail/worker/route.ts');assert.ok(worker.indexOf('await processWelcome()')<worker.indexOf('if(!managedOutboundLive())'));
});
test('welcome uses the single claimed immutable record and archives the contract before provider send',async()=>{
 const steps=[];let claim=true;
 const {processWelcome}=load('lib/rv-onboarding-mail-188.ts',{
 './rv-mail-server':{env:()=> 're_example',db:()=>({rpc:async(name,args)=>{steps.push(name);if(name==='rv188_claim_welcome'){if(!claim)return {data:null};claim=false;return {data:{id:'receipt-1',brokerage_id:'brokerage-1',admin_id:null,recipient:'verified-agent@example.test',signer_name:'Agent A',brokerage_name:'Orange Realty',agreement:{document_text:'Original'}}}}if(name==='rv188_mail_brand')return {data:brand};if(name==='rv188_reserve_welcome')return {data:'log-1'};if(name==='rv188_finish_welcome'){assert.equal(args.p_status,'accepted');return {data:true}}throw Error(name)}})},
 './rv-resend-server':{resendSystemIdentity:()=>({from:'notifications@realvolt.ca'}),deliverResend:async m=>{steps.push('send');assert.equal(m.to,'verified-agent@example.test');assert.equal(m.from,'notifications@realvolt.ca');assert.equal(m.attachments.at(-1).filename,'contract.pdf');return {status:'accepted',providerId:'test-id'}}},
 './rv-outbound-182l':{managedOutboundLive:()=>false},'./rv-custom-domain-182k':{},'./rv-mail-archive-182n':{archiveSentFiles:async()=>steps.push('archive')},
 './rv-onboarding-brand-188':{renderOnboarding,headerName:load('lib/rv-onboarding-brand-188.ts').headerName,welcomeLetter:load('lib/rv-onboarding-brand-188.ts').welcomeLetter},'./rv-agreement-pdf-188':{agreementAttachment:async a=>{assert.equal(a.document_text,'Original');return {filename:'contract.pdf',content:'test'}}}
 });
 assert.equal((await processWelcome()).status,'accepted');assert.ok(steps.indexOf('archive')<steps.indexOf('send'));
 assert.equal((await processWelcome()).status,'not-claimed');assert.equal(steps.filter(s=>s==='send').length,1);
});

test('welcome letter is individually addressed, includes letterhead and safe manager sign-off, and preserves invite behavior',()=>{
 const b={...brand,address:'100 Test Street\nSurrey, BC',manager_name:'Jane <Manager>'};
 const m=renderOnboarding(b,'New Agent','welcome','https://realvolt.ca/login/','agreement.pdf');
 assert.match(m.text,/100 Test Street\nSurrey, BC/);
 assert.match(m.text,/Dear New Agent,/);assert.match(m.text,/Thank you/);
 assert.match(m.text,/Warm regards,\nJane <Manager>\nBrokerage Management/);
 assert.match(m.html,/100 Test Street<br>Surrey, BC/);assert.match(m.html,/Jane &lt;Manager&gt;/);assert.doesNotMatch(m.html,/<Manager>/);
 assert.match(renderOnboarding({...b,manager_name:''},'Agent','welcome','https://realvolt.ca/login/','agreement.pdf').text,/Warm regards,\nBrokerage Management/);
 assert.doesNotMatch(renderOnboarding(b,'Agent','invite','https://realvolt.ca/login/').text,/Thank you|Jane <Manager>/);
});
test('welcome attachment adds a separate branded PDF cover while retaining the canonical agreement attachment',async()=>{
 const exports={};const js=ts.transpileModule(read('lib/rv-agreement-pdf-188.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('exports','require',js)(exports,id=>{assert.equal(id,'pdf-lib');return pdf});
 const a={id:'10000000-0000-4000-8000-000000000001',version:2,document_text:'ORIGINAL AGREEMENT\nAgent 80%; brokerage 20%.',published_at:'2026-12-17T00:00:00Z',acceptance:{signer_name:'Agent A',signer_email:'agent@example.test',accepted_at:'2026-12-17T00:01:00Z',consent:'I agree.'}};
 const letter=load('lib/rv-onboarding-brand-188.ts').welcomeLetter({...brand,logo:'',address:'100 Test Street\nSurrey, BC',manager_name:'Jane Manager'},'Agent A');
 const file=await exports.agreementAttachment(a,letter);
 assert.match(file.filename,/\.pdf$/);
 const doc=await pdf.PDFDocument.load(Buffer.from(file.content,'base64'));
 assert.equal(doc.getPageCount(),2);
 // The exact prior canonical receipt remains embedded, independent of the new cover.
 assert.ok(doc.catalog.get(pdf.PDFName.of('Names')));
});
