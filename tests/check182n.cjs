const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
let ts;try{ts=require('typescript')}catch{ts=require('/opt/nvm/versions/node/v22.16.0/lib/node_modules/typescript')}
const root=path.resolve(__dirname,'..');
function walk(p){return fs.readdirSync(p,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(path.join(p,x.name)):[path.join(p,x.name)])}
const files=[...walk(path.join(root,'app')),...walk(path.join(root,'lib'))].filter(p=>/\.tsx?$/.test(p));
for(const file of files){const src=fs.readFileSync(file,'utf8');const r=ts.transpileModule(src,{fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,strict:true}});const errors=(r.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);assert.equal(errors.length,0,file+': '+errors.map(x=>ts.flattenDiagnosticMessageText(x.messageText,' ')).join('; '));}
function load(name){const text=fs.readFileSync(path.join(root,'lib',name),'utf8'),compiled=ts.transpileModule(text,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;const m={exports:{}};new Function('module','exports','require',compiled)(m,m.exports,require);return m.exports;}
const {parseComposeFiles,boundedJSON,COMPOSE_LIMIT}=load('rv-mail-files-182n.ts');const {deliverResend}=load('rv-resend-server.ts');
const f=(filename,buf)=>({filename,content:Buffer.from(buf).toString('base64')});const pdf=f('sample.pdf','%PDF-test');const png=f('sample.png',[137,80,78,71,13,10,26,10,0]);const jpg=f('sample.jpg',[255,216,255,1]);
let n=0;function pass(fn){fn();n++}
(async()=>{
pass(()=>assert.deepEqual(parseComposeFiles(undefined),[]));pass(()=>assert.deepEqual(parseComposeFiles([pdf,png,jpg]),[pdf,png,jpg]));pass(()=>assert.throws(()=>parseComposeFiles([{...pdf,filename:'a.exe'}])));pass(()=>assert.throws(()=>parseComposeFiles([f('x.png','%PDF-test')])));pass(()=>assert.throws(()=>parseComposeFiles([{...pdf,filename:'../a.pdf'}])));pass(()=>assert.throws(()=>parseComposeFiles([{...pdf,content:'%%%'}])));pass(()=>assert.throws(()=>parseComposeFiles(Array(6).fill(pdf))));pass(()=>assert.throws(()=>parseComposeFiles([f('a.pdf',Buffer.concat([Buffer.from('%PDF-'),Buffer.alloc(COMPOSE_LIMIT)]))])));
assert.deepEqual(await boundedJSON(new Request('https://test.invalid',{method:'POST',body:'{"x":1}'}),100),{x:1});n++;
await assert.rejects(()=>boundedJSON(new Request('https://test.invalid',{method:'POST',body:'{"x":100}'}),3));n++;
const msg={from:'info@realvolt.ca',name:'RealVolt',to:'dummy@example.com',subject:'Test',text:'Test',attachments:[pdf,png,jpg],idempotencyKey:'test/182n'};let called=0;
const fake=async(url,init)=>{called++;assert.equal(url,'https://api.resend.com/emails');assert.equal(JSON.parse(init.body).attachments.length,3);return Response.json({id:'provider-test-id'});};assert.equal((await deliverResend(msg,'re_test',fake)).status,'accepted');n++;
await assert.rejects(()=>deliverResend({...msg,from:'info@other.example'},'re_test',fake));assert.equal(called,1);n++;
assert.equal((await deliverResend({...msg,from:'info@other.example'},'re_test',fake,'other.example')).providerId,'provider-test-id');n++;
await assert.rejects(()=>deliverResend({...msg,attachments:[f('bad.jpg','not an image')]},'re_test',fake));n++;
console.log(`${files.length} TypeScript/TSX files passed transpile syntax checks; ${n} mock attachment/transport checks passed. No database or network requests performed.`);
})().catch(e=>{console.error(e);process.exitCode=1});
