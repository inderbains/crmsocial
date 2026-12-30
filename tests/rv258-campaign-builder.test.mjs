import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
import {schedule,validatePlan,targeting,imageBytes} from '../supabase/functions/meta-campaign-pilot/policy.mjs';
import * as policy from '../supabase/functions/meta-campaign-pilot/policy.mjs';
const read=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const user='11111111-1111-1111-1111-111111111111',conn='22222222-2222-2222-2222-222222222222',asset='33333333-3333-3333-3333-333333333333',page='44444444-4444-4444-4444-444444444444',planId='55555555-5555-5555-5555-555555555555',draftId='66666666-6666-6666-6666-666666666666';
const day=new Date(Date.now()+3*86400000).toISOString().slice(0,10);
const plan={id:planId,user_id:user,meta_connection_id:conn,meta_ad_account_id:asset,meta_page_id:page,creative_draft_id:draftId,special_ad_category:'HOUSING',campaign_name:'Test ad',campaign_goal:'website_visits',headline:'Explore a home',description:'A sample test',destination_url:'https://example.com/',call_to_action:'LEARN_MORE',placements:['Facebook'],daily_budget:20,planned_start:day,planned_end:day,rv258_settings:{country:'CA',audience:'canada'},status:'Draft'};
const account={id:'123',name:'Test CAD',currency:'CAD',account_status:1,timezone_name:'America/Vancouver'};
const bytes=Buffer.alloc(30,10);bytes.set([255,216,255],0);bytes.set([255,217],28);const jpeg='data:image/jpeg;base64,'+bytes.toString('base64');
test('lifetime cents use account timezone and DST; budgets, invalid dates and non-CAD rejected',()=>{
 const p={...plan,planned_start:'2030-03-09',planned_end:'2030-03-11',daily_budget:20};
 const r=schedule(p,{...account,timezone_name:'America/Toronto'},Date.UTC(2029,0,1));assert.equal(r.lifetime_budget,6000);assert.equal(r.start_time,'2030-03-09T05:00:00.000Z');assert.equal(r.end_time,'2030-03-12T04:00:00.000Z');
 for(const bad of [{daily_budget:4.99},{daily_budget:200},{daily_budget:10.123},{planned_end:'2030-02-28'},{planned_start:'2030-02-30'}])assert.throws(()=>schedule({...p,...bad},account,Date.UTC(2029,0,1)));
 assert.throws(()=>schedule(p,{...account,currency:'USD'},Date.UTC(2029,0,1)));assert.throws(()=>schedule(p,account,Date.UTC(2031,0,1)));
});
test('targeting requires provider-verified Canadian housing geography; ignores prohibited injected targeting',()=>{
 const p={...plan,rv258_settings:{country:'CA',audience:'city',city_key:'123',city_query:'Surrey',age_min:50,interests:['not allowed']}};
 const settings=validatePlan(p);
 assert.throws(()=>targeting(p,settings,{key:'123',country_code:'US',type:'city'}));
 assert.deepEqual(targeting(p,settings,{key:'123',country_code:'CA',type:'city'}),{geo_locations:{cities:[{key:'123',radius:30,distance_unit:'kilometer'}]},publisher_platforms:['facebook'],targeting_automation:{advantage_audience:0}});
 assert.throws(()=>validatePlan({...p,special_ad_category:'NONE'}));assert.throws(()=>validatePlan({...p,campaign_goal:'instant_leads'}));assert.throws(()=>validatePlan({...p,destination_url:'http://example.com'}));assert.throws(()=>imageBytes('https://example.com/image'));assert.equal(imageBytes(jpeg).bytes.length,30);
});
function harness({owner=user,photoSource='upload',duplicate=false,failPath='',scope='agent',management=true}={}){
 const events=[],writes=[],updates=[];let handler;let reserved=duplicate;
 const rows={office_agents:[],rv_meta_assets:[{id:asset,connection_id:conn,asset_type:'ad_account',meta_asset_id:'act_123',status:'available',asset_name:'Test account'},{id:page,connection_id:conn,asset_type:'facebook_page',meta_asset_id:'456',status:'available'}],rv_meta_connections:[{id:conn,owner_user_id:owner,connection_scope:scope,connection_status:'connected',granted_scopes:management?['ads_read','ads_management']:['ads_read']}],rv_meta_secret_tokens:[{connection_id:conn,user_access_token:'cipher',expires_at:null}],meta_ad_plans:[plan],social_drafts:[{id:draftId,user_id:user,payload:{purpose:'ad',photoSource,photo:'uploaded'}}],rv258_meta_submissions:[]};
 function query(table){let filters=[],action='select',value;
 const q={select(){return q},eq(k,v){filters.push([k,v]);return q},limit(){return q},order(){return q},maybeSingle(){return Promise.resolve(run(true))},single(){return Promise.resolve(run(true))},insert(v){action='insert';value=v;return q},update(v){action='update';value=v;return q},then(res,rej){return Promise.resolve(run(false)).then(res,rej)}};
 function run(one){if(action==='insert'){assert.equal(table,'rv258_meta_submissions');if(reserved)return {error:{code:'23505'},data:null};reserved=true;events.push('reserve');return {data:{id:'reservation'},error:null}}if(action==='update'){updates.push(value);return {data:null,error:null}}const found=(rows[table]||[]).filter(r=>filters.every(([k,v])=>r[k]===v));return {data:one?(found[0]||null):found,error:null}}
 return q}
 const db={auth:{getUser:async()=>({data:{user:{id:user,email_confirmed_at:'yes'}},error:null})},from:query};
 const source=ts.transpileModule(read('supabase/functions/meta-campaign-pilot/index.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const sandbox={exports:{},Deno:{env:{get:k=>({APP_URL:'https://realvolt.ca',META_GRAPH_VERSION:'v23.0',SUPABASE_URL:'https://example.com',SUPABASE_SERVICE_ROLE_KEY:'test',RV_META_TOKEN_KEY:'test'})[k]},serve:f=>{handler=f}},require:id=>id==='npm:@supabase/supabase-js@2'?{createClient:()=>db}:id==='./token-crypto.mjs'?{openToken:async()=> 'test',readKey:async()=> 'test'}:policy,URL,URLSearchParams,Response,Request,AbortSignal,crypto,Date,Error,JSON,Uint8Array,fetch:async(url,opt)=>{const path=url.pathname.split('/').slice(2).join('/');if(opt.method==='GET'){assert.equal(path,'act_123');return Response.json(account);}events.push(path);writes.push({path,params:Object.fromEntries(opt.body)});if(path===failPath)return Response.json({error:{code:100}},{status:400});return Response.json(path==='act_123/adimages'?{images:{upload:{hash:'a'.repeat(32)}}}:{id:String(1000+writes.length)});}};
 vm.runInNewContext(source,sandbox);
 const request=async(extra={})=>{const r=await handler(new Request('https://example.com',{method:'POST',headers:{origin:'https://realvolt.ca',authorization:'Bearer test'},body:JSON.stringify({action:'submit',asset_id:asset,plan_id:planId,image:jpeg,confirm:true,rights:true,confirm_cents:2000,confirm_timezone:account.timezone_name,...extra})}));return {status:r.status,data:await r.json()}};
 return {request,writes,events,updates}
}
test('mock provider receives complete paused hierarchy, explicit budget and no activation',async()=>{
 const h=harness();const r=await h.request();assert.equal(r.status,200,JSON.stringify(r));assert.equal(r.data.state,'paused');
 assert.deepEqual(h.events,['reserve','act_123/campaigns','act_123/adsets','act_123/adimages','act_123/adcreatives','act_123/ads']);
 assert.equal(h.writes[0].params.status,'PAUSED');assert.equal(h.writes[1].params.status,'PAUSED');assert.equal(h.writes[4].params.status,'PAUSED');assert.equal(h.writes[1].params.lifetime_budget,'2000');assert.deepEqual(JSON.parse(h.writes[0].params.special_ad_categories),['HOUSING']);assert.equal(h.updates.at(-1).state,'paused');
 const retry=await h.request();assert.equal(retry.status,400);assert.equal(h.writes.length,5);
});
test('server rejects cross-user/office grants, missing permissions, sample images and changed confirmation before any provider writes',async()=>{
 for(const options of [{owner:'someone else'},{scope:'brokerage'},{management:false},{photoSource:'sample'},{duplicate:true}]){const h=harness(options);const r=await h.request();assert.notEqual(r.status,200);assert.equal(h.writes.length,0);}
 for(const extra of [{confirm:false},{rights:false},{confirm_cents:100},{confirm_timezone:'UTC'}]){const h=harness();const r=await h.request(extra);assert.notEqual(r.status,200);assert.equal(h.writes.length,0);}
});
test('failure after provider writes records uncertainty and blocks duplicate creation',async()=>{
 const h=harness({failPath:'act_123/adsets'});const r=await h.request();assert.equal(r.status,400);assert.equal(h.updates.at(-1).state,'uncertain');assert.equal(h.writes.length,2);await h.request();assert.equal(h.writes.length,2);
});
test('migration and frontend restrict spend, keep payment provider-hosted, and isolate legacy draft-only pilot',()=>{
 const sql=read('supabase/258_meta_campaign_builder.sql'),fn=read('supabase/functions/meta-campaign-pilot/index.ts'),ui=read('app/meta-ads.tsx'),builder=read('app/campaign-builder-258.tsx');
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);assert.match(sql,/REVOKE ALL ON public.rv258_meta_submissions FROM PUBLIC,anon,authenticated/);assert.match(sql,/plan_id uuid NOT NULL UNIQUE/);
 assert.doesNotMatch(fn,/status:\s*['"]ACTIVE['"]/);assert.match(fn,/\.eq\('owner_user_id',user.id\).*\.eq\('connection_scope','agent'\)/);
 assert.match(ui,/Goal & account','Ad creative','Audience','Budget & dates','Review & submit/);assert.match(ui,/!pilotDraftOnly&&<CampaignPreview/);assert.match(ui,/!pilotDraftOnly&&view==='billing'/);
 assert.match(builder,/https:\/\/business.facebook.com\/billing_hub\//);assert.match(builder,/https:\/\/ads.google.com\/aw\/billing\/summary/);assert.match(builder,/Review & publish in Meta/);assert.match(builder,/Submit to Meta \(paused\)/);
});
