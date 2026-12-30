import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const env={APP_URL:'https://realvolt.ca/?old=value',SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'test',META_APP_ID:'1',META_APP_SECRET:'fake',META_GRAPH_VERSION:'v99.0',META_CONFIG_ID:'123',RV_META_TOKEN_KEY:'test',GOOGLE_ADS_CLIENT_ID:'1',GOOGLE_ADS_CLIENT_SECRET:'fake',GOOGLE_ADS_API_VERSION:'v26'};
function harness(slug,scope='agent'){
 const source=read('supabase/functions/'+slug+'/index.ts').replace(/^import .*\n/gm,'');
 let handler;const calls=[],store=[];
 const db={auth:{admin:{getUserById:async()=>({data:{user:{email_confirmed_at:'2026-01-01'}},error:null})}},from(table){
 const q={delete(){return q},eq(){return q},select(){return q},is(){return q},limit(){return q},maybeSingle:async()=>({data:table==='rv_meta_oauth_states'?{owner_user_id:'u',connection_scope:scope,brokerage_id:scope==='brokerage'?'b':null,expires_at:'2099-01-01'}:null,error:null}),then(resolve,reject){return Promise.resolve({error:null,data:[]}).then(resolve,reject)}};return q;
 },rpc:async(name,args)=>{store.push({name,args});return {data:true,error:null}}};
 const ctx={createClient:()=>db,readKey:async()=>({}),sealToken:async()=> 'encrypted',Deno:{env:{get:n=>env[n]},serve:h=>handler=h},Request,Response,URL,URLSearchParams,Date,crypto,TextEncoder,AbortSignal,console,fetch:async(u)=>{const url=String(u);calls.push(url);let data=url.includes('/oauth/access_token')?{access_token:'fake-token',expires_in:3600}:url.includes('/me/permissions')?{data:[]}:url.includes('/me?')?{id:'fake',name:'Test'}:{data:[]};return Response.json(data)}};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.None,target:ts.ScriptTarget.ES2022}}).outputText,ctx);
 return {get:query=>handler(new Request('https://example.invalid/function?'+query)),calls,store};
}
test('Meta cancellation returns to workspace without making provider calls',async()=>{
 const h=harness('meta-connect');const r=await h.get('error=access_denied');
 assert.equal(r.status,303);assert.equal(r.headers.get('location'),'https://realvolt.ca/workspace/?meta=cancelled');assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(h.calls.length,0);
});
for(const scope of ['agent','brokerage'])test('successful Meta callback persists the connection and returns to the appropriate workspace: '+scope,async()=>{
 const h=harness('meta-connect',scope);const r=await h.get('code=fake&state=fake');
 assert.equal(r.status,303);assert.equal(r.headers.get('location'),'https://realvolt.ca/workspace/?meta=connected'+(scope==='brokerage'?'&meta_scope=brokerage':''));
 assert.equal(h.store.filter(x=>x.name==='rv161_store_meta_connection').length,1);assert.equal(r.headers.get('referrer-policy'),'no-referrer');
});
test('Google invalid state returns to workspace without making provider calls',async()=>{
 const h=harness('google-ads-connect');const r=await h.get('state=invalid');
 assert.equal(r.status,303);assert.equal(r.headers.get('location'),'https://realvolt.ca/workspace/?google_ads=invalid_state');assert.equal(h.calls.length,0);
});
test('Google successful redirect uses the same pinned path and strips existing APP_URL query',()=>{
 const source=read('supabase/functions/google-ads-connect/index.ts');const statement=source.match(/^const redirect=.*;$/m)[0];
 const r=vm.runInNewContext(statement.replace("(s:string)","(s)")+'redirect("connected")',{URL,Response,origin:'https://realvolt.ca'});
 assert.equal(r.headers.get('location'),'https://realvolt.ca/workspace/?google_ads=connected');
});
function simulateWorkspace(query,admin=false,returnSurface=''){
 const w=read('app/realvolt-workspace.tsx');const callback= w.match(/else if\(callback\.has\('meta'\)\|\|callback\.has\('google_ads'\)\)\{([\s\S]*?)\n  \}/)[1].replace('const target:Page=','const target=');
 const calls={};const window={sessionStorage:{getItem:key=>key==='realvolt:meta-return:u'?returnSurface:null,removeItem:key=>{calls.cleared=key}},location:{pathname:'/workspace/',hash:'#_=_'},history:{state:{important:'preserved'},replaceState:(state,_,url)=>{calls.state=state;calls.url=url}}};
 vm.runInNewContext(callback,{callback:new URLSearchParams(query),isBrokerageAdmin:admin,user:{id:'u'},window,setPage:p=>calls.page=p,setSectionView:s=>calls.section=s,notify:s=>calls.notice=s});return calls;
}
test('OAuth returns to the correct application, clears callback flags and preserves history',()=>{
 for(const [q,surface,expected] of [['meta=connected','','Connections'],['meta=failed','organic','Connections'],['meta=connected','ads','Advertising Connections'],['meta=cancelled','ads','Advertising Connections'],['google_ads=connected','','Advertising Connections'],['google_ads=failed','organic','Advertising Connections']]){
  const x=simulateWorkspace(q,false,surface);assert.equal(x.page,expected);assert.equal(x.section,'Overview');assert.equal(x.url,'/workspace/');assert.equal(x.state.important,'preserved');assert.equal(x.state.realvoltWorkspace.page,expected);assert.match(x.notice,/authorization/);
  if(q.startsWith('meta='))assert.equal(x.cleared,'realvolt:meta-return:u');
 }
});
test('brokerage routing is available only to the verified brokerage admin',()=>{
 assert.equal(simulateWorkspace('meta=connected&meta_scope=brokerage',true).section,'Office Meta Accounts');assert.equal(simulateWorkspace('meta=connected&meta_scope=brokerage',false,'ads').page,'Connections');
});
test('legacy root callback forwards only recognized results, not credentials or user-provided redirect URLs',()=>{
 const src=read('app/page.tsx');const code=src.match(/if\(q\.has\('meta'\)\|\|q\.has\('google_ads'\)\)\{.*\}/)[0];let url;
 const run=q=>vm.runInNewContext('(function(){'+code+'})()',{q:new URLSearchParams(q),URLSearchParams,window:{location:{replace:x=>url=x}}});
 run('meta=connected&code=secret&next=https://attacker.invalid');assert.equal(url,'/workspace/?meta=connected');url=undefined;run('meta=bogus');assert.equal(url,undefined);
});

