import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const workspace=read('app/realvolt-workspace.tsx'),home=read('app/workspace-home.tsx');
const dates=read('app/personal-dates.tsx'),settings=read('app/mail-settings-182k1.tsx'),mail=read('app/rv-mail.tsx');

test('independent agent sidebar restricts only Transactions and Leaderboard',()=>{
 const list=workspace.match(/const navItems=page==='My workspace'\?(\[.*?\]):page==='CRM'/)[1];
 const nav=new Function('hasBrokerage','isBrokerageAdmin','return '+list);
 assert.deepEqual(nav(false,false),['My DDF & Listings','Open Houses','Agent Website','Social Studio','CRM','Email Centre','SignVolt','My profile & billing']);
 assert.ok(nav(true,false).includes('Transactions'));
 assert.ok(nav(true,false).includes('Leaderboard'));
 assert.ok(!nav(true,false).includes('Back Office'));
 assert.ok(nav(true,true).includes('Back Office'));
 assert.match(workspace,/setIndependentAgent\(!membership.error&&!membership.data\?\.brokerage_id\)/);
 assert.match(workspace,/if\(!hasBrokerage&&\(p==='Transactions'\|\|p==='Leaderboard'\)\)return/);
 assert.match(workspace,/page==='Leaderboard'&&hasBrokerage&&<AgentLeaderboard/);
 assert.match(workspace,/page==='Transactions'&&hasBrokerage\|\|page==='Back Office'/);
 assert.ok(workspace.includes("['Transactions','Leaderboard'].includes(saved.page)"));
 assert.ok(workspace.includes("['Transactions','Leaderboard'].includes(destination.page)"));
});

test('dashboard retains all other cards, monthly goal, quote, and reminder tabs',()=>{
 const expression=home.match(/const modules=(.*?);\n/)[1];
 const icons=['Database','Home','Globe2','Megaphone','Users','FolderCheck','PenLine','Building2','Trophy'];
 const cards=new Function('independentAgent','isBrokerageAdmin',...icons,'return '+expression);
 const list=(i,a)=>cards(i,a,...icons).map(c=>c.name);
 assert.deepEqual(list(true,false),['My DDF & Listings','Open Houses','Agent Website','Social Studio','CRM','SignVolt']);
 assert.deepEqual(list(false,false),['My DDF & Listings','Open Houses','Agent Website','Social Studio','CRM','Transactions','SignVolt','Leaderboard']);
 assert.ok(list(false,true).includes('Back Office'));
 assert.match(dates,/Monthly sales goal/);
 assert.match(dates,/savePref\('goal',e\)/);
 assert.match(dates,/label:'Reminder Dates'/);
 assert.match(dates,/label:'Upcoming Dates'/);
 assert.match(dates,/label:'Notifications'/);
 assert.match(dates,/<SmartInbox037 tabs=\{tabs\}/);
});

test('email settings keep personal email and hide only independent brokerage controls',()=>{
 assert.match(workspace,/hideBrokerageSettings=\{independentAgent\}/);
 assert.match(settings,/if\(hideBrokerageSettings\)return/);
 assert.match(settings,/<PersonalEmailSettings sender=/);
 assert.match(settings,/const allowed=!hideBrokerageSettings&&access==='allowed'/);
 assert.match(settings,/\{allowed&&<>/);
 assert.match(settings,/\{allowed&&officeVisited&&<div/);
 assert.match(settings,/\{allowed&&domainVisited&&<div/);
 assert.match(settings,/response.status===403/);
});

test('email notification is added to existing list, opens exact message, and marks it read',()=>{
 assert.match(dates,/session\?\.user.id!==userId/);
 assert.match(dates,/view=notifications/);
 assert.match(dates,/notificationItems.push\(\.\.\.emailItems\)/);
 assert.match(dates,/count:notificationCount,items:notificationItems,unreadCount:notificationCount/);
 assert.match(dates,/setInterval\(\(\)=>void refreshMail\(\),15000\)/);
 assert.match(dates,/onOpen:\(\)=>onOpenMail\(m.id\)/);
 assert.match(workspace,/setNotificationMail\(id\);setPage\('Email Centre'\)/);
 assert.match(mail,/initialMessageId\|\|contact\)return/);
 assert.match(mail,/message.id!==initialMessageId/);
 assert.match(mail,/setSelected\(message\)/);
 assert.match(mail,/action:'read',id:message.id/);
});

// Exercise the actual mailbox route with a disposable in-memory storage adapter.
// No real account, network or service-role credential is used in tests.
const owner='agent-one',identity='personal-one',other='agent-two';
const id=n=>('00000000-0000-4000-8000-'+String(n).padStart(12,'0'));
const row=(n,overrides={})=>({id:id(n),user_id:owner,identity_id:identity,recipient:'me@realvolt.ca',sender:'sender@example.com',subject:'Subject '+n,body:'Private body',received_at:new Date(1700000000000+n*1000).toISOString(),read_at:null,trashed:false,...overrides});
function fixture(){
 const rows=[...Array.from({length:102},(_,i)=>row(i+1)),row(200,{user_id:other}),row(201,{identity_id:'brokerage-one'}),row(202,{trashed:true}),row(203,{read_at:'2024-01-01'})];
 const db=()=>({from(table){
  assert.equal(table,'rv182f_inbox');
  const filters=[];let columns='',limit=Infinity,one=false,patch=null,count=false,sort=false;
  const q={select(c,o){columns=c;count=o?.count==='exact';return q},eq(k,v){filters.push(r=>r[k]===v);return q},is(k,v){filters.push(r=>r[k]===v);return q},order(){sort=true;return q},limit(n){limit=n;return q},maybeSingle(){one=true;return q},update(p){patch=p;return q},then(ok,bad){
   try{let matches=rows.filter(r=>filters.every(f=>f(r)));if(sort)matches.sort((a,b)=>b.received_at.localeCompare(a.received_at));if(patch)matches.forEach(r=>Object.assign(r,patch));const data=matches.slice(0,limit).map(r=>Object.fromEntries(columns.split(',').map(k=>[k,r[k]])));return Promise.resolve({data:one?data[0]??null:data,count:count?matches.length:null,error:null}).then(ok,bad);}catch(e){return Promise.reject(e).then(ok,bad);}
  }};return q;
 }});
 const actor=async req=>{if(req.headers.get('authorization')!=='Bearer test-token')throw Error('Unauthorized');return {id:owner}};
 const personalSender=async u=>{assert.equal(u,owner);return {id:identity}};
 const source=read('app/api/rv-mail/mailbox/route.ts').replace(/^import .*;\n/gm,'').replace(/^export /gm,'');
 const route=new Function('actor','db','personalSender','provisionManaged','managedOutboundLive','personalOutboundIdentity',stripTypeScriptTypes(source)+'\nreturn {GET,POST};')(actor,db,personalSender,()=>{},()=>true,()=>{});
 const req=(query='',body,authorized=true)=>new Request('http://local/api/rv-mail/mailbox/'+query,{headers:authorized?{authorization:'Bearer test-token'}:{},...(body?{method:'POST',body:JSON.stringify(body)}:{})});
 return {route,req,rows};
}
test('notification API returns only own unread personal mailbox metadata and exact count',async()=>{
 const {route,req}=fixture();
 const response=await route.GET(req('?view=notifications'));
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'no-store');
 const result=await response.json();
 assert.equal(result.count,102);assert.equal(result.items.length,100);
 assert.equal(result.items[0].id,id(102));
 assert.ok(result.items.every(m=>Object.keys(m).sort().join(',')==='id,received_at,sender,subject'));
 assert.equal((await route.GET(req('?view=notifications',null,false))).status,403);
});
test('exact email lookup and read remain private even outside recent 100 rows',async()=>{
 const {route,req,rows}=fixture();
 assert.equal((await route.GET(req('?message='+id(200)))).status,404);
 assert.equal((await route.GET(req('?message='+id(201)))).status,404);
 assert.equal((await route.GET(req('?message='+id(202)))).status,404);
 assert.equal((await route.GET(req('?message=invalid'))).status,400);
 const message=await (await route.GET(req('?message='+id(1)))).json();
 assert.equal(message.message.id,id(1));
 assert.equal(message.message.body,'Private body');
 assert.equal((await route.POST(req('',{action:'read',id:id(200)}))).status,404);
 assert.equal(rows.find(r=>r.id===id(200)).read_at,null);
 assert.equal((await route.POST(req('',{action:'read',id:id(1)}))).status,200);
 const result=await (await route.GET(req('?view=notifications'))).json();
 assert.equal(result.count,101);
});
