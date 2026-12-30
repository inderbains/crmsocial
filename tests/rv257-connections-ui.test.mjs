import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function render(path,state,props={}){
 const module={exports:{}};
 let index=0;
 const icon=()=>React.createElement('span',{'aria-hidden':'true'});
 const req=name=>{
  if(name==='react')return {useEffect(){},useState:initial=>[index<state.length?state[index++]:typeof initial==='function'?initial():initial,()=>{}]};
  if(name==='lucide-react')return new Proxy({}, {get:()=>icon});
  if(name.endsWith('.module.css'))return new Proxy({}, {get:(o,k)=>k==='__esModule'?false:String(k)});
  if(name==='../lib/supabase')return {getSupabase:()=>null};
  if(name==='./google-ads-164')return {default:()=>React.createElement('p',null,'Google Ads section'),__esModule:true};
  if(name==='./google-ads-manager-170')return {default:({enabled})=>React.createElement('p',null,enabled?'Campaign access enabled':'Campaign access unavailable'),__esModule:true};
  return require(name);
 };
 const compiled=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true},reportDiagnostics:true});
 assert.equal(compiled.diagnostics.length,0);
 vm.runInNewContext(compiled.outputText,{module,exports:module.exports,require:req,URL,console});
 return renderToStaticMarkup(React.createElement(module.exports.default,{userId:'agent-a',notify:()=>{},onOpenAds:()=>{},...props}));
}
const c=(id,scope,owner,office=null,status='connected',scopes=['pages_manage_posts','instagram_content_publish','ads_management'])=>({id,connection_scope:scope,owner_user_id:owner,brokerage_id:office,meta_user_name:id,meta_user_id:id,connection_status:status,granted_scopes:scopes,connected_at:'2026-12-29T00:00:00Z'});
const a=(id,connection_id,asset_type,asset_name,status='available',is_default=false)=>({id,connection_id,asset_type,asset_name,meta_asset_id:id,status,is_default,extra:{}});
const agent=c('Agent identity','agent','agent-a');
const other=c('Other identity','agent','agent-b');
const office=c('Office identity','brokerage','agent-a','office-a');
const foreign=c('Foreign office','brokerage','agent-b','office-b');
const assets=[a('page','Agent identity','facebook_page','Agent page','available',true),a('ig','Agent identity','instagram_account','Agent instagram'),a('ads','Agent identity','ad_account','Agent advertising'),a('private','Other identity','facebook_page','Private page'),a('office','Office identity','facebook_page','Brokerage page'),a('foreign','Foreign office','facebook_page','Foreign page')];
test('disconnected view has one clear authorization action and three channel cards',()=>{
 const html=render('app/meta-connections.tsx',[[],[],null,'Brokerage','',false,'']);
 assert.equal((html.match(/>Connect Meta</g)||[]).length,1);
 for(const label of ['Facebook','Instagram','Meta Ads','Google Ads section','My accounts'])assert.match(html,new RegExp(label));
 assert.match(html,/Not connected/);assert.match(html,/Connection help/);
});
test('authorized agent sees only own assets, current default and reconnect action',()=>{
 const html=render('app/meta-connections.tsx',[[agent,other,office,foreign],assets,'office-a','Office A','',false,'']);
 for(const name of ['Agent page','Agent instagram','Agent advertising','Reconnect Meta','Default','Set default'])assert.match(html,new RegExp(name));
 for(const name of ['Private page','Brokerage page','Foreign page'])assert.doesNotMatch(html,new RegExp(name));
});
test('organic connections show only publishing accounts, never paid ad accounts, billing or Google Ads',()=>{
 const html=render('app/meta-connections.tsx',[[agent,other,office,foreign],assets,'office-a','Office A','',false,''],{surface:'organic'});
 for(const name of ['Social Connections','Agent page','Agent instagram','Reconnect Meta'])assert.match(html,new RegExp(name));
 assert.doesNotMatch(html,/Agent advertising|Google Ads section|Ads Manager|Billing &amp; payments|Brokerage page|Private page/);
 const disconnected=render('app/meta-connections.tsx',[[],[],null,'Brokerage','',false,''],{surface:'organic'});
 assert.match(disconnected,/Connect Meta/);assert.doesNotMatch(disconnected,/Google Ads section|Ads Manager|Billing &amp; payments/);
});
test('advertising connections retain Meta ad identities and Google Ads without organic publishing controls',()=>{
 const html=render('app/meta-connections.tsx',[[agent,other,office,foreign],assets,'office-a','Office A','',false,''],{surface:'ads'});
 for(const name of ['Advertising Connections','Agent advertising','Agent page','Agent instagram','Page identity for ads','Google Ads section','Ads Manager','Billing &amp; payments'])assert.match(html,new RegExp(name));
 assert.doesNotMatch(html,/Social publishing accounts|Organic publishing requires|Brokerage page|Private page/);
});
test('brokerage UI shows office-only assets and identifies the personal Ads Manager action',()=>{
 const html=render('app/meta-connections.tsx',[[agent,other,office,foreign],assets,'office-a','Office A','',false,''],{initialScope:'brokerage'});
 assert.match(html,/Office A — Office accounts/);assert.match(html,/Brokerage page/);assert.match(html,/Personal Ads Manager/);
 assert.doesNotMatch(html,/Agent page|Private page|Foreign page|Google Ads section/);
 const denied=render('app/meta-connections.tsx',[[office],assets,null,'Brokerage','',false,''],{initialScope:'brokerage'});
 assert.match(denied,/Brokerage administrator access required/);assert.doesNotMatch(denied,/Brokerage page/);
});
test('missing permissions and reconnect status are not misrepresented as ready',()=>{
 const missing=c('Agent identity','agent','agent-a',null,'connected',[]);
 const html=render('app/meta-connections.tsx',[[missing],assets,null,'Brokerage','',false,'']);
 assert.match(html,/Permission needed/);assert.match(html,/Publishing permission requires Meta approval/);
 const expired=c('Agent identity','agent','agent-a',null,'needs_reauthorization');
 const reconnect=render('app/meta-connections.tsx',[[expired],assets,null,'Brokerage','',false,'']);
 assert.match(reconnect,/Reconnect needed/);assert.doesNotMatch(reconnect,/>Set default<|>Default</);
});
test('Google Ads shows useful next step and only enables campaigns after an eligible default',()=>{
 const disconnected=render('app/google-ads-164.tsx',[{connected:false,accounts:[],default_customer_id:null},'','']);
 assert.match(disconnected,/Connect Google Ads/);assert.match(disconnected,/Campaign access unavailable/);
 const account={customer_id:'123',name:'Test account',manager:false,status:'ENABLED',currency:'CAD',timezone:'America/Vancouver'};
 const google=render('app/google-ads-164.tsx',[{connected:true,accounts:[account],default_customer_id:'123'},'','']);
 assert.match(google,/Test account/);assert.match(google,/Campaign access enabled/);
 const noDefault=render('app/google-ads-164.tsx',[{connected:true,accounts:[account],default_customer_id:null},'','']);
 assert.match(noDefault,/Set default/);assert.match(noDefault,/Campaign access unavailable/);
});
test('authorization, default, disconnect, and pause still use existing server actions',()=>{
 const meta=read('app/meta-connections.tsx'),google=read('app/google-ads-164.tsx'),manager=read('app/google-ads-manager-170.tsx'),css=read('app/connections-257.module.css');
 assert.match(meta,/functions.invoke\('meta-connect',\{body:\{action,\.\.\.values\}\}\)/);
 assert.match(meta,/run\('start',\{scope,/);assert.match(meta,/run\('default',\{connection_id:c.id,asset_id:a.id\}\)/);assert.match(meta,/run\('disconnect',\{connection_id:c.id\}\)/);
 assert.match(meta,/rpc\('is_brokerage_admin'/);assert.match(meta,/pilotReadOnly\|\|!!busy/);
 assert.match(google,/functions.invoke\('google-ads-connect'/);assert.match(google,/accounts.google.com/);
 assert.match(manager,/functions.invoke\('google-ads-manage'/);assert.match(manager,/confirm:a==='pause'/);assert.doesNotMatch(manager,/run\('activate'|run\('create'/);
 assert.match(css,/@media\(max-width:680px\)/);assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
});

