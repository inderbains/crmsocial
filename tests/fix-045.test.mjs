import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=(path)=>readFileSync(new URL(path,root),'utf8');
const personal=read('app/personal-dates.tsx');
const inbox=read('app/SmartInbox037.tsx');
const home=read('app/workspace-home.tsx');
const css=read('app/SmartInbox037.module.css');
const sql=read('supabase/045_agent_and_brokerage_home.sql');

test('editable quote has no motivation heading and reminder button is renamed',()=>{
 assert.match(personal,/quoteEditing\?<form/);
 assert.match(personal,/Edit the displayed quote directly/);
 assert.doesNotMatch(personal,/My motivation/);
 assert.match(personal,/\+ Add reminder/);
 assert.doesNotMatch(personal,/\+ Add date/);
});
test('sales goal uses only month firm sales and not legal completion event',()=>{
 assert.match(personal,/\.in\('rv_stage',\['Sold','Completed','Archived'\]\)/);
 assert.match(personal,/\.gte\('rv_firm_date',monthStart\)/);
 assert.match(personal,/\.lte\('rv_firm_date',today\)/);
 assert.match(personal,/\.eq\('kind','Sale'\)/);
 assert.match(personal,/\.gt\('sale_price',0\)/);
});
test('brokerage goal uses existing secure brokerage leaderboard',()=>{
 assert.match(personal,/db\.rpc\('rv_brokerage_sales_leaderboard'/);
 assert.match(personal,/brokerageHome\?'Office monthly sales goal':'Monthly sales goal'/);
 assert.match(home,/brokerageHome=\{isBrokerageAdmin\}/);
 assert.match(home,/brokerageId=\{brokerageId\}/);
});
test('three dashboard tabs keep completed reminders accessible without adding a fourth category',()=>{
 for(const label of ['Notifications','Upcoming Dates','Reminder Dates'])assert.ok(personal.includes("label:'"+label+"'"));
 assert.match(personal,/entries\.filter\(x=>!x\.completed\)/);
 assert.match(personal,/completedReminderItems:InboxItem\[\]=entries\.filter\(x=>x\.completed\)/);
 assert.match(personal,/history:\{label:'Completed reminders',items:completedReminderItems/);
 assert.match(personal,/count:reminderItems\.length,items:reminderItems/);
 assert.match(personal,/completed:!editing\.completed/);
 assert.match(personal,/editing\.completed\?'Reopen reminder':'Mark completed'/);
 assert.match(inbox,/useState<InboxKey\|null>\(null\)/);
 assert.match(inbox,/setShowHistory\(false\)/);
 assert.match(inbox,/historyActive\?'Back to outstanding reminders'/);
});
test('preferences tables have brokerage admin RLS and private agent settings',()=>{
 assert.match(sql,/CREATE TABLE IF NOT EXISTS public\.rv_agent_dashboard_preferences/);
 assert.match(sql,/CREATE TABLE IF NOT EXISTS public\.rv_brokerage_dashboard_preferences/);
 assert.match(sql,/user_id=auth\.uid\(\)/);
 assert.match(sql,/public\.is_brokerage_admin\(brokerage_id\)/);
});
test('existing Back Office code is not included or overwritten',()=>{
 assert.doesNotMatch(home,/back-office-dashboard\.tsx/);
 assert.match(css,/\.personalMain\{grid-template-columns/);
});
