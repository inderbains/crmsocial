import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const source=fs.readFileSync(new URL('../app/SmartInbox037.tsx',import.meta.url),'utf8');
function renderHarness(){
 let cursor=0;const states=[];
 const hooks={useState(initial){const index=cursor++;if(!(index in states))states[index]=initial;return [states[index],next=>{states[index]=typeof next==='function'?next(states[index]):next}]},useEffect(){},useRef:value=>({current:value}),useId:()=> 'panel'};
 const jsx=(type,props,key)=>({type,props,key});
 const require=name=>{if(name==='react')return hooks;if(name==='react/jsx-runtime')return {jsx,jsxs:jsx,Fragment:'fragment'};if(name.endsWith('.module.css'))return {__esModule:true,default:new Proxy({}, {get:(_o,key)=>String(key)})};throw Error('Unexpected dependency '+name)};
 const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const module={exports:{}};vm.runInNewContext(js,{module,exports:module.exports,require,Math,Boolean});const Inbox=module.exports.default;
 return tabs=>{cursor=0;return Inbox({tabs,ariaLabel:'Workspace updates'})};
}
const descendants=node=>Array.isArray(node)?node.flatMap(descendants):node&&typeof node==='object'?[node,...descendants(node.props?.children)]:[];
const buttonText=node=>Array.isArray(node)?node.map(buttonText).join(''):typeof node==='string'||typeof node==='number'?String(node):node&&typeof node==='object'?buttonText(node.props?.children):'';
const get=(tree,label)=>descendants(tree).find(x=>x.type==='button'&&buttonText(x).startsWith(label));
test('Completed reminders can be reopened from Reminder Dates without changing the three tab layout or outstanding count',()=>{
 const render=renderHarness();let opened='';const tabs=[
  {key:'new',label:'Notifications',count:0,items:[],empty:'No notifications'},
  {key:'upcoming',label:'Upcoming Dates',count:0,items:[],empty:'No upcoming dates'},
  {key:'reminders',label:'Reminder Dates',count:1,items:[{id:'a',title:'Call client',detail:'Outstanding',onOpen:()=>{opened='a'}}],empty:'No outstanding reminders',history:{label:'Completed reminders',empty:'No completed reminders',items:[{id:'b',title:'Sent documents',detail:'Completed reminder',onOpen:()=>{opened='b'}}]}}
 ];
 let tree=render(tabs);assert.equal(descendants(tree).filter(x=>x.type==='button').length,3);assert.equal(get(tree,'Completed reminders'),undefined);
 get(tree,'Reminder Dates').props.onClick();tree=render(tabs);assert.equal(get(tree,'Reminder Dates').props['aria-pressed'],true);assert.match(buttonText(get(tree,'Reminder Dates')),/1$/);assert.ok(get(tree,'Call client'));assert.ok(get(tree,'Completed reminders'));assert.equal(get(tree,'Sent documents'),undefined);
 get(tree,'Completed reminders').props.onClick();tree=render(tabs);assert.equal(get(tree,'Call client'),undefined);assert.ok(get(tree,'Sent documents'));assert.match(buttonText(get(tree,'Reminder Dates')),/1$/);
 get(tree,'Sent documents').props.onClick();assert.equal(opened,'b');
 get(tree,'Back to outstanding reminders').props.onClick();tree=render(tabs);assert.ok(get(tree,'Call client'));assert.equal(get(tree,'Sent documents'),undefined);
 get(tree,'Completed reminders').props.onClick();tree=render(tabs);get(tree,'Upcoming Dates').props.onClick();tree=render(tabs);assert.equal(get(tree,'Completed reminders'),undefined);get(tree,'Reminder Dates').props.onClick();tree=render(tabs);assert.ok(get(tree,'Call client'));assert.equal(get(tree,'Sent documents'),undefined);
});
test('Existing tabs without history keep their original behavior',()=>{
 const render=renderHarness(),tabs=[{key:'review',label:'Review',count:0,items:[],empty:'No outstanding document reviews'}];
 let tree=render(tabs);get(tree,'Review').props.onClick();tree=render(tabs);assert.equal(get(tree,'Completed reminders'),undefined);assert.match(buttonText(tree),/No outstanding document reviews/);
});
