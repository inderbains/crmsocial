import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const source=readFileSync(new URL('../app/personal-dates.tsx',import.meta.url),'utf8');
const effect=source.match(/useEffect\(\(\)=>\{([\s\S]*?)\},\[db,load,userId,database\]\);/g)?.at(-1);
// Select just the notification lifecycle (rather than executing unrelated dashboard effects).
const effectSource=source.slice(source.indexOf(' useEffect(()=>{\n  let live=true,refreshing=false;\n  const refresh='),source.indexOf(' },[db,load,userId,database]);')+' },[db,load,userId,database]);'.length);
assert.ok(effect&&effectSource.includes('rv037-agent-notices-'),'notification effect must be testable');
const compiled=ts.transpileModule(effectSource,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;

function harness({pilot=false,fail=false,rejectLeave=false}={}){
 const channels=new Map(),pendingLeaves=[],timers=new Map(),listeners=new Map(),removed=[];
 let uuid=0,tid=0,loads=0,dates=0,cleanup;
 const db={channel(topic){
  if(channels.has(topic))return channels.get(topic);
  const c={topic,subscribed:false,callback:null,filter:null,
   on(kind,filter,fn){
    if(c.subscribed||fail)throw Error('cannot add `'+kind+'` callbacks for realtime:'+topic+' after `subscribe()`.');
    c.filter=filter;c.callback=fn;return c;
   },
   subscribe(){c.subscribed=true;return c;}
  };
  channels.set(topic,c);return c;
 },removeChannel(c){
  removed.push(c.topic);
  if(rejectLeave)return Promise.reject(Error('leave failed'));
  return new Promise(resolve=>pendingLeaves.push(()=>{channels.delete(c.topic);resolve('ok')}));
 }};
 const context={db,database:pilot?{}:undefined,userId:'synthetic-agent',isPanelActive:()=>true,load:()=>{loads++;return Promise.resolve()},setToday:()=>{dates++},brokerageDay:()=>'2026-12-29',
  crypto:{randomUUID:()=>String(++uuid)},setInterval:fn=>{const id=++tid;timers.set(id,fn);return id},clearInterval:id=>timers.delete(id),
  window:{addEventListener:(event,fn)=>{listeners.set(event,fn)},removeEventListener:(event,fn)=>{if(listeners.get(event)===fn)listeners.delete(event)}},
  useEffect:fn=>{cleanup=fn()}};
 return {mount(){vm.runInNewContext(compiled,context);return cleanup},channels,pendingLeaves,timers,listeners,removed,
  get loads(){return loads},get dates(){return dates}};
}
test('reopening workspace before old realtime leave completes uses a new topic',async()=>{
 const h=harness();const close=h.mount();const first=[...h.channels.values()][0];
 assert.equal(first.subscribed,true);assert.equal(first.filter.filter,'recipient_id=eq.synthetic-agent');assert.equal(first.filter.table,'rv_transaction_notifications');
 close();assert.equal(h.pendingLeaves.length,1);assert.equal(h.channels.size,1);
 const closeAgain=h.mount();assert.equal(h.channels.size,2);const second=[...h.channels.values()][1];
 assert.notEqual(first.topic,second.topic);assert.equal(second.subscribed,true);
 await new Promise(resolve=>setImmediate(resolve));const before=h.loads;first.callback();assert.equal(h.loads,before);second.callback();assert.equal(h.loads,before+1);
 h.pendingLeaves.shift()();await Promise.resolve();assert.equal(h.channels.size,1);assert.equal(h.channels.get(second.topic),second);
 closeAgain();assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);h.pendingLeaves.shift()();await Promise.resolve();assert.equal(h.channels.size,0);
});
test('rapid brokerage-id changes and StrictMode-style remounts cannot re-register subscribed callbacks',()=>{
 const h=harness();for(let i=0;i<6;i++){const close=h.mount();close();}
 assert.equal(h.channels.size,6);assert.equal(new Set(h.removed).size,6);assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);
 for(const finish of h.pendingLeaves)finish();
});
test('realtime setup failure does not crash the workspace or disable polling and focus refresh',async()=>{
 const h=harness({fail:true});const close=h.mount();assert.equal(h.loads,1);assert.equal(h.removed.length,1);
 h.listeners.get('focus')();assert.equal(h.loads,1);await new Promise(resolve=>setImmediate(resolve));h.listeners.get('focus')();assert.equal(h.loads,2);[...h.timers.values()][0]();assert.equal(h.loads,2);assert.equal(h.dates,1);await new Promise(resolve=>setImmediate(resolve));[...h.timers.values()][0]();assert.equal(h.loads,3);
 close();assert.equal(h.timers.size,0);assert.equal(h.listeners.size,0);assert.equal(h.removed.length,1);h.pendingLeaves[0]();
});
test('pilot mode remains polling-only; cleanup rejection is nonfatal',async()=>{
 const pilot=harness({pilot:true});pilot.mount()();assert.equal(pilot.channels.size,0);assert.equal(pilot.loads,1);
 const h=harness({rejectLeave:true});h.mount()();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.removed.length,1);assert.doesNotThrow(()=>h.mount()());
 await new Promise(resolve=>setImmediate(resolve));
});
