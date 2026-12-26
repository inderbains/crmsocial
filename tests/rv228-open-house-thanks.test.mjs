import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createHash,timingSafeEqual} from 'node:crypto';
import vm from 'node:vm';
import {renderOpenHouseThanks,loadOpenHouseBrand} from '../lib/rv-open-house-thanks.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const input={visitorName:'Alex Client',address:'11883 River Road',city:'Surrey',agentName:'Rabaab Bains',brokerageName:'Orange Realty',agentEmail:'agent@example.test',agentPhone:'604-555-0100'};
test('professional open house email has matching HTML and text, personal greeting and property details',()=>{
 const mail=renderOpenHouseThanks(input);
 assert.equal(mail.subject,'Thank you for visiting 11883 River Road');
 for(const value of ['Hi Alex,','11883 River Road','Surrey','Rabaab Bains','Orange Realty','agent@example.test','604-555-0100','Warm regards,']){
  assert.ok(mail.html.includes(value),value);
  assert.ok(mail.text.includes(value),value);
 }
 assert.match(mail.html,/max-width:600px/);
 assert.doesNotMatch(mail.html,/<img|<script|https?:\/\//i);
});
test('all profile and visitor content is escaped; bad contact fields cannot inject HTML or headers',()=>{
 const mail=renderOpenHouseThanks({...input,visitorName:'<script>alert(1)</script>',address:'<img src=x>\r\nBcc: unwanted@example.test',city:'<b>City</b>',agentName:'<a>L</a>',brokerageName:'A&B',agentEmail:'bad@example.test\r\nBcc:foo',agentPhone:'<iframe>'});
 assert.doesNotMatch(mail.html,/<script|<img|<iframe|<b>City|<a>L/);
 assert.match(mail.html,/&lt;img/);
 assert.match(mail.html,/A&amp;B/);
 assert.doesNotMatch(mail.subject,/[\r\n]/);
 assert.doesNotMatch(mail.text,/bad@example.test/);
 assert.ok(mail.subject.length<=250);
});
test('missing optional branding does not block email',()=>{
 const mail=renderOpenHouseThanks({});
 assert.equal(mail.subject,'Thank you for visiting the open house');
 assert.match(mail.text,/Hi there,/);
 assert.match(mail.text,/Your open house host/);
 assert.doesNotMatch(mail.html,/undefined|null|Property visited/);
});
function setup({open=true,consent=true,contactConsent='Opted in',unsubscribed=false,enabled=true,live=true,wrongOwner=false,expired=false,secretConfigured=true,claim=true,branding=null}={}){
 const secret='test-only-cron-secret-0123456789';
 const job={id:'job',user_id:'owner',open_house_checkin_id:open?'checkin':null,recipient:'visitor@example.test',contact_id:'contact',sender:'agent@realvolt.ca',subject:'Scheduled subject',body:'Original body',due_at:new Date(Date.now()-(expired?25*3600000:0)).toISOString()};
 const calls=[],updates=[];
 const db=()=>({from:table=>{
  let update=null,filters={};
  const query={select:()=>query,eq:(k,v)=>{filters[k]=v;return query;},lt:()=>query,lte:()=>query,order:()=>query,limit:async()=>({data:[job]}),update:data=>{update=data;updates.push(data);return query;},then:resolve=>resolve({error:null}),maybeSingle:async()=>{
   if(table==='rv_mail_schedule')return {data:claim?{id:'job'}:null};
   if(table==='open_house_checkins')return {data:wrongOwner?null:{event_id:'event',visitor_name:input.visitorName,owner_user_id:'owner',visitor_email:job.recipient,marketing_consent:consent,contact_id:'contact'}};
   if(table==='open_house_events')return {data:{auto_thank_you:enabled,address:input.address,city:input.city,agent_name:input.agentName,brokerage_name:input.brokerageName,agent_email:input.agentEmail,agent_phone:input.agentPhone}};
   throw Error('Unexpected table '+table);
  },single:async()=>({data:{email:job.recipient,communication_consent:contactConsent}})};
  return query;
 }});
 const code=stripTypeScriptTypes(read('app/api/rv-mail/worker/route.ts'),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'')+'\nthis.post=POST;';
 const sandbox={Response,Date,Error,createHash,timingSafeEqual,managedOutboundLive:()=>live,processWelcome:async()=>({status:'not-claimed'}),assertNotUnsubscribed:async()=>{if(unsubscribed)throw Error('Unsubscribed');},renderOpenHouseThanks,loadOpenHouseBrand:async()=>branding,db,env:()=>secretConfigured?secret:'short',sendMail:async(...args)=>{calls.push(args);return {status:'accepted'};}};
 vm.runInNewContext(code,sandbox);
 return {calls,updates,run:async(auth='Bearer '+secret)=>sandbox.post(new Request('https://example.test/worker',{method:'POST',headers:{authorization:auth}}))};
}
test('worker sends the branded email only after the existing consent and ownership checks',async()=>{
 const w=setup();const result=await w.run();assert.equal(result.status,200);assert.equal((await result.json()).processed,1);assert.equal(w.calls.length,1);
 const args=w.calls[0];assert.equal(args[0],'owner');assert.equal(args[1],'visitor@example.test');assert.equal(args[2],'Thank you for visiting 11883 River Road');assert.match(args[3],/Hi Alex,/);assert.equal(args[7],'agent@realvolt.ca');assert.match(args[8],/Thank you for coming by/);assert.equal(w.updates.at(-1).status,'accepted');
 for(const options of [{consent:false},{contactConsent:'Opted out'},{unsubscribed:true},{enabled:false},{wrongOwner:true},{expired:true},{live:false},{secretConfigured:false},{claim:false}]){
  const x=setup(options);await x.run();assert.equal(x.calls.length,0,JSON.stringify(options));
 }
 const rejected=setup();assert.equal((await rejected.run('Bearer wrong')).status,401);assert.equal(rejected.calls.length,0);
});
test('ordinary scheduled mail retains its original content and sender',async()=>{
 const w=setup({open:false});await w.run();assert.equal(w.calls.length,1);
 const args=w.calls[0];assert.equal(args[2],'Scheduled subject');assert.equal(args[3],'Original body');assert.equal(args[7],'agent@realvolt.ca');assert.equal(args.length,8);
});
test('existing unique registration and queue guards remain in place',()=>{
 const registrations=read('supabase/021_open_house_qr_checkin.sql'),queue=read('supabase/146_open_house_thank_you.sql');
 assert.match(registrations,/UNIQUE\(event_id,visitor_email\)/);
 assert.match(registrations,/UPDATE public\.open_house_checkins SET last_seen_at=now\(\)/);
 assert.match(queue,/unique index if not exists rv_mail_one_thanks_per_checkin/);
 assert.match(queue,/after insert on public\.open_house_checkins/);
});

const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3LsAAAAASUVORK5CYII=';
const brand={name:'Orange Realty',logo:png,mime:'image/png'};
test('only validated embedded logos render on the right of the brokerage name',()=>{
 const mail=renderOpenHouseThanks(input,brand);
 assert.match(mail.html,/Orange Realty<\/td><td align="right"/);
 assert.match(mail.html,/src="cid:rv-open-house-logo"/);
 assert.match(mail.html,/alt="Orange Realty logo"/);
 assert.deepEqual(mail.inlineLogo,{filename:'brokerage-logo.png',content:png,content_id:'rv-open-house-logo'});
 assert.doesNotMatch(mail.html,/https?:\/\//i);
 assert.ok(!mail.html.includes(png));
 for(const logo of [{...brand,logo:'https://example.test/logo.png'},{...brand,mime:'image/svg+xml'},{...brand,logo:Buffer.from('garbage').toString('base64')},{...brand,logo:'A'.repeat(700000)}]){
  const result=renderOpenHouseThanks(input,logo);assert.equal(result.inlineLogo,undefined);assert.doesNotMatch(result.html,/<img/);
 }
});
test('brokerage branding is resolved only from the event owner’s unambiguous matching membership',async()=>{
 function make({members=[{brokerage_id:'office-a'}],brokerages=[{id:'office-a',name:'Orange Realty'}],rpcBrand=brand}={}){
  const calls=[];const store={from:table=>({
   select:()=>({eq:(col,owner)=>({limit:async()=>{calls.push([table,col,owner]);return {data:members,error:null};}}),in:async(col,ids)=>{calls.push([table,col,ids]);return {data:brokerages,error:null};}})
  }),rpc:async(name,args)=>{calls.push([name,args]);return {data:rpcBrand,error:null}}};
  return {calls,resolve:(name='orange realty')=>loadOpenHouseBrand(store,'event-owner',name)};
 }
 const legit=make();assert.deepEqual(await legit.resolve(),brand);assert.deepEqual(legit.calls[0],['brokerage_members','user_id','event-owner']);assert.deepEqual(legit.calls.at(-1),['rv188_mail_brand',{p_brokerage:'office-a'}]);
 for(const opts of [{members:[]},{brokerages:[{id:'not-member',name:'Orange Realty'}]},{members:[{brokerage_id:'office-a'},{brokerage_id:'office-b'}],brokerages:[{id:'office-a',name:'Orange Realty'},{id:'office-b',name:'Orange Realty'}]},{rpcBrand:{...brand,name:'Other Brokerage'}}]){
  const x=make(opts);assert.equal(await x.resolve(),null);
 }
 const other=make();assert.equal(await other.resolve('Other Brokerage'),null);assert.ok(!other.calls.some(c=>c[0]==='rv188_mail_brand'));
});
test('worker passes an embedded brokerage logo only for a permitted open-house courtesy email',async()=>{
 const w=setup({branding:brand});assert.equal((await w.run()).status,200);assert.equal(w.calls.length,1);
 assert.match(w.calls[0][8],/cid:rv-open-house-logo/);assert.deepEqual(w.calls[0][9],{filename:'brokerage-logo.png',content:png,content_id:'rv-open-house-logo'});
 const blocked=setup({branding:brand,consent:false});await blocked.run();assert.equal(blocked.calls.length,0);
});
test('personal mail transport keeps branding inline and does not archive it as a user attachment',async()=>{
 const code=stripTypeScriptTypes(read('lib/rv-mail-server.ts'),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'')+'\nthis.send=sendMail;';
 const calls=[],archives=[];
 const chain={eq:()=>chain,select:()=>chain,maybeSingle:async()=>({data:{id:'mail-id'},error:null})};
 const sandbox={Error,fetch,process:{env:{NEXT_PUBLIC_SUPABASE_URL:'https://example.test',SUPABASE_SERVICE_ROLE_KEY:'fake'}},createClient:()=>({rpc:async()=>({data:'mail-id',error:null}),from:()=>({update:()=>chain})}),personalLive:()=>true,personalOutbound:async()=>({identity:{email:'agent@realvolt.ca',display_name:'Agent'},key:'re_fake',domain:'realvolt.ca'}),archiveSentFiles:async(...a)=>archives.push(a),deliverResend:async m=>{calls.push(m);return {status:'accepted',providerId:'fake-id'};}};
 vm.runInNewContext(code,sandbox);
 const mail=renderOpenHouseThanks(input,brand),file={filename:'property.pdf',content:Buffer.from('%PDF-1.4').toString('base64')};
 const result=await sandbox.send('owner','visitor@example.test',mail.subject,mail.text,'contact',[file],false,'agent@realvolt.ca',mail.html,mail.inlineLogo);
 assert.equal(result.status,'accepted');assert.equal(calls[0].attachments.length,2);assert.equal(calls[0].attachments[1].content_id,'rv-open-house-logo');assert.equal(archives[0][2].length,1);assert.equal(archives[0][2][0].filename,'property.pdf');
 await assert.rejects(sandbox.send('owner','visitor@example.test','Subject','Text',null,[],false,'agent@realvolt.ca','<p>no inline logo</p>',mail.inlineLogo),/Invalid inline branding/);
});
