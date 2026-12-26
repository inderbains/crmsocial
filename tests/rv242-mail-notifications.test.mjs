import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const route=stripTypeScriptTypes(read('app/api/rv-mail/brokerage/route.ts').replace(/^import .*;\n/gm,'').replace(/\bexport /g,''));
const msg='00000000-0000-4000-8000-000000000001';
function fixture(authorized=true){
 const calls=[];
 const store={from:()=>({select:()=>({eq:()=>({eq:async()=>({data:authorized?[{brokerage_id:'office'}]:[]})})})}),rpc:async(name,args)=>{calls.push([name,args]);if(name==='rv147_admin')return {data:authorized};if(name==='rv242_office_mail')return {data:args.p_message?{message:{id:args.p_message}}:{items:[{id:msg,sender:'test@example.invalid',subject:'Test',received_at:'2026-01-01'}],count:1}};throw Error('Unexpected RPC')}};
 const mod=new Function('actor','db','boundedJSON','parseComposeFiles',route+'\nreturn {GET,POST};')(async()=>({id:'admin'}),()=>store,async req=>req.json(),()=>[]);
 return {calls,mod};
}
test('office notification API returns scoped metadata and reads exact message for verified admin',async()=>{
 const f=fixture();
 const a=await f.mod.GET(new Request('https://example.invalid/api/rv-mail/brokerage?view=notifications'));
 assert.equal(a.status,200);assert.equal((await a.json()).items[0].id,msg);
 assert.deepEqual(f.calls[1],['rv242_office_mail',{p_user:'admin',p_brokerage:'office',p_message:null}]);
 const b=await f.mod.POST(new Request('https://example.invalid/api/rv-mail/brokerage',{method:'POST',body:JSON.stringify({action:'read',id:msg})}));
 assert.equal(b.status,200);assert.equal((await b.json()).message.id,msg);
 assert.ok(f.calls.some(([n,a])=>n==='rv242_office_mail'&&a.p_message===msg&&a.p_brokerage==='office'));
});
test('unauthorized callers cannot query or mark office mail',async()=>{
 const f=fixture(false);
 assert.equal((await f.mod.GET(new Request('https://example.invalid/api/rv-mail/brokerage?view=notifications'))).status,403);
 const r=await f.mod.POST(new Request('https://example.invalid/api/rv-mail/brokerage',{method:'POST',body:JSON.stringify({action:'read',id:msg})}));
 assert.ok(r.status>=400);assert.ok(!f.calls.some(([n])=>n==='rv242_office_mail'));
});
test('dashboard routes brokerage and private notices to their corresponding mailboxes',()=>{
 const d=read('app/personal-dates.tsx'),w=read('app/realvolt-workspace.tsx'),m=read('app/rv-mail.tsx'),b=read('app/brokerage-mail-147.tsx'),s=read('supabase/242_office_mail_notifications.sql');
 assert.match(d,/const mailEnabled=!database&&Boolean\(onOpenMail\)/);
 assert.match(d,/brokerageHome\?'\/api\/rv-mail\/brokerage\/\?view=notifications':'\/api\/rv-mail\/mailbox\/\?view=notifications'/);
 assert.match(w,/initialOfficeMessageId=\{isBrokerageAdmin\?notificationMail:undefined\}/);
 assert.match(m,/initialMessageId=\{initialOfficeMessageId\}/);
 assert.match(b,/action:'read',id:opened/);
 assert.match(s,/m.brokerage_id=p_brokerage/);
 assert.match(s,/public.rv147_admin\(p_user,p_brokerage\)/);
 assert.match(s,/SET read_at=coalesce\(m.read_at,now\(\)\)/);
 assert.match(s,/REVOKE ALL ON FUNCTION public.rv242_office_mail\(uuid,uuid,uuid\) FROM public,anon,authenticated/);
});
