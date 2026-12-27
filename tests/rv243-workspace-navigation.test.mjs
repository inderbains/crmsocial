import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const w=read('app/realvolt-workspace.tsx'),home=read('app/workspace-home.tsx'),mail=read('app/rv-mail.tsx'),css=read('app/workspace-layout-243.css');
const navExpression=w.match(/const navItems=(.*?);\n/)[1];
const pages=['Overview','Design Studio','Content Calendar','Drafts','Connections','Brand Kit','Property Pages','Open Houses','My DDF & Listings','Automations','Meta Ads','Email & Alerts'];
const socialPages=pages.filter(p=>!['Open Houses','My DDF & Listings','Email & Alerts'].includes(p));
const nav=(page,admin=false)=>new Function('page','onHome','inMailbox','isBrokerageAdmin','backOfficeMenus','socialPages','return '+navExpression)(page,page==='My workspace',page==='Email Centre',admin,['Dashboard'],socialPages);
test('dashboard has no workspace sidebar and contains a direct Email Centre card',()=>{
 assert.deepEqual(nav('My workspace'),[]);
 assert.match(w,/!noShellSidebar&&<aside/);
 assert.match(w,/onMail=\{\(\)=>navigate\('Email Centre'\)\}/);
 assert.match(home,/name:'Email Centre'/);
 assert.match(home,/m.name==='Email Centre'\?onMail\?\.\(\)/);
 assert.match(css,/\.rv-app-main\.rv-app-main-full\s*\{[^}]*margin-left: 0/);
});
test('every module gets only its existing navigation, not the Social Studio fallback',()=>{
 assert.ok(nav('CRM').includes('Pipeline'));
 assert.ok(nav('CRM').includes('Automations'));
 assert.ok(!nav('CRM').includes('Design Studio'));
 assert.ok(nav('SignVolt').includes('Drafts'));
 assert.ok(!nav('SignVolt').includes('Meta Ads'));
 assert.ok(nav('Transactions').includes('Yearly GST report'));
 assert.equal(nav('Transactions')[nav('Transactions').indexOf('Yearly GST report')-1],'Agent earnings & fees');
 assert.deepEqual(nav('Open Houses'),['Open Houses']);
 assert.deepEqual(nav('My DDF & Listings'),['My DDF & Listings']);
 assert.deepEqual(nav('Email Centre'),[]);
 assert.deepEqual(nav('Email & Alerts'),['Email Centre','Email & Alerts']);
 assert.deepEqual(nav('Overview'),socialPages);
 assert.deepEqual(nav('My profile & billing'),['My profile & billing','Appearance & Theme']);
});
test('same-named CRM and signing sections do not navigate away to a Social Studio page',()=>{
 const pageNav=w.match(/const pageNav=(.*?);\n/)[1];
 const open=w.match(/function openAppNav\(item:string\)\{([\s\S]*?)\n \}/)[1];
 for(const [page,section] of [['CRM','Overview'],['CRM','Automations'],['SignVolt','Drafts'],['Transactions','Listings'],['Transactions','Agent earnings & fees'],['Overview','Design Studio'],['Email & Alerts','Email Centre']]){
  const calls=[];
  const f=new Function('page','inSocial','item','navigate','navigateSection','const pageNav='+pageNav+';'+open.replace(' as Page',''));
  f(page,socialPages.includes(page),section,x=>calls.push(['page',x]),x=>calls.push(['section',x]));
  assert.deepEqual(calls,[[['Overview','Email & Alerts'].includes(page)?'page':'section',section]]);
 }
});
test('mail keeps its unified folder controls, plus an existing campaign link; mailbox notification deep links unchanged',()=>{
 assert.match(w,/const noShellSidebar=onHome\|\|inMailbox/);
 assert.match(w,/onOpenAlerts=\{\(\)=>navigate\('Email & Alerts'\)\}/);
 assert.match(mail,/aria-label="Mail folders"/);
 assert.match(mail,/onClick=\{onOpenAlerts\}/);
 assert.match(w,/initialOfficeMessageId=\{isBrokerageAdmin\?notificationMail:undefined\}/);
 assert.match(w,/initialMessageId=\{isBrokerageAdmin\?undefined:notificationMail\}/);
 assert.match(w,/onOpenMail=\{openNotificationMail\}/);
});
test('all office navigation groups preserve existing administrative functions',()=>{
 const group=w.match(/const backOfficeGroups=([\s\S]*?);\n/)[1];
 const labels=new Function('return '+group)().flatMap(g=>g.items);
 for(const item of ['Review queue','Agents & profiles','New agent setup','Plans & monthly fees','Cheque printing','EFT payments','Agent payments','Payroll & salaries','Trust & bank','Bank reconciliation','Reports','Audit & controls','Brokerage Control','Brokerage settings','Smart Forms','Office DDF & Listings','Office Meta Accounts','Office Lead Routing','Office Marketing Dashboard'])assert.ok(labels.includes(item),item);
 assert.ok(!labels.includes('Brokerage Mailbox'));
 assert.match(w,/sectionView==='Brokerage Mailbox'&&<RealVoltMail/); // old links still work
});
