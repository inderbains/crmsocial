import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const root=new URL('../',import.meta.url);
const read=p=>fs.readFileSync(new URL(p,root),'utf8');
const nav=stripTypeScriptTypes(read('lib/rv-mail-navigation-237.ts')).replace(/export /g,'');
const {mailNavigation,officeFolderFor}=new Function(nav+'\nreturn {mailNavigation,officeFolderFor}')();
test('brokerage administrator defaults to one office inbox and one compose button',()=>{
 const x=mailNavigation({admin:true});
 assert.equal(x.scope,'office');assert.equal(x.canUseOffice,true);
 assert.deepEqual(x.folders,['Compose','Inbox','Sent','Drafts','Settings']);
 assert.equal(x.folders.filter(x=>x==='Inbox').length,1);
 assert.equal(x.folders.filter(x=>x==='Compose').length,1);
 assert.equal(officeFolderFor('Inbox'),'inbox');assert.equal(officeFolderFor('Compose'),'compose');assert.equal(officeFolderFor('Sent'),'sent');assert.equal(officeFolderFor('Drafts'),'drafts');assert.equal(officeFolderFor('Settings'),undefined);
});
test('administrator office cannot switch scope; private notification still opens only its owner’s private mail',()=>{
 for(const opts of [{admin:true,personalNotification:true},{admin:true,personalNotification:true,choice:'personal'}]){
  const x=mailNavigation(opts);assert.equal(x.scope,'personal');assert.ok(x.folders.includes('Drafts'));assert.ok(x.folders.includes('Trash'));
 }
 assert.equal(mailNavigation({admin:true,choice:'personal'}).scope,'office');
 assert.equal(mailNavigation({admin:true,personalNotification:true,choice:'office'}).scope,'personal');
});
test('non-admin, independent and embedded CRM views cannot select office',()=>{
 for(const opts of [{admin:false,choice:'office'},{admin:true,hideBrokerage:true,choice:'office'},{admin:true,contact:true,choice:'office'}]){
  const x=mailNavigation(opts);assert.equal(x.scope,'personal');assert.equal(x.canUseOffice,false);
 }
 assert.deepEqual(mailNavigation({admin:true,contact:true}).folders,['Compose','Sent','Scheduled']);
});
test('one shared navigation controls the office and private panes, hiding other content',()=>{
 const mail=read('app/rv-mail.tsx'),office=read('app/brokerage-mail-147.tsx'),settings=read('app/mail-settings-182k1.tsx'),workspace=read('app/realvolt-workspace.tsx');
 assert.match(mail,/hidden=\{settingsOpen\|\|scope!=='office'\}/);
 assert.match(mail,/hidden=\{settingsOpen\|\|scope!=='personal'\}/);
 assert.match(mail,/folder=\{officeFolder\} navigationKey=\{officeNavKey\} onFolderChange=\{setOfficeFolder\}/);
 assert.doesNotMatch(mail,/My personal mail|Back to brokerage mailbox|switchMailbox/);assert.doesNotMatch(settings,/Open my personal mailbox/);assert.doesNotMatch(mail,/aria-label="Choose mailbox"/);
 assert.match(office,/\{!embedded&&<nav className="rvms-office-tabs"/);
 assert.match(office,/\{!embedded&&<div className="rvms-office-summary"/);
 assert.match(settings,/<BrokerageMail[^>]*folder="settings"/);
 assert.match(workspace,/sectionView==='Brokerage Mailbox'&&<RealVoltMail/);
 assert.doesNotMatch(workspace,/<BrokerageMail/);
 assert.match(office,/expectedSender:sender/);
 assert.match(mail,/expectedSender:data.sender.email/);
 assert.doesNotMatch(mail,/confirm\(/);assert.doesNotMatch(office,/confirm\(/);
});

test('shared draft CRUD uses authorized office scope, version checks and separate storage',()=>{
 const route=read('app/api/rv-mail/brokerage/route.ts'),office=read('app/brokerage-mail-147.tsx'),sql=read('supabase/237_shared_brokerage_drafts.sql');
 assert.match(route,/await context\(req\)/);assert.match(route,/await check\(\)/);
 assert.match(route,/const draftsTable='rv237_brokerage_drafts'/);
 assert.match(route,/from\(draftsTable\).select\('id,recipient,subject,body,updated_at'\).eq\('brokerage_id',id\)/);
 for(const action of ['update','delete'])assert.match(route,new RegExp("\\."+action+"\\([^)]*\\)\\.eq\\('brokerage_id',id\\)\\.eq\\('id',draftId\\)\\.eq\\('updated_at',version\\)"));
 assert.match(route,/insert\(\{\.\.\.data,brokerage_id:id\}\)/);
 assert.match(sql,/enable row level security/i);assert.match(sql,/revoke all on table public.rv237_brokerage_drafts from public, anon, authenticated/i);
 assert.match(sql,/grant select, insert, update, delete[^;]*to service_role/i);assert.doesNotMatch(sql,/rv182f_drafts/);
 assert.match(office,/view==='drafts'/);assert.match(office,/Save draft/);assert.match(office,/files.length>0/);
 assert.match(office,/action:'deleteDraft',id:draft.id,updatedAt:draft.updated_at/);
});


