import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CLOSING_PACKET_BUCKET,MAX_PACKET_BYTES,MAX_ATTACHMENTS_BYTES,base64Bytes,closingPacketMetadata,closingPacketPath,readReviewedClosingPacket,sha256Hex,storeClosingPacket} from '../supabase/functions/_shared/closing-packet-217.mjs';
const brokerage='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', deal='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', side='seller';
const bytes=new Uint8Array(3*1024*1024);
const attachments=Array.from({length:3},(_,i)=>({filename:`supporting-${i}.pdf`,content:Buffer.from(bytes).toString('base64')}));
const packet={from:'office@example.test',reply_to:'office@example.test',to:['lawyer@example.test'],subject:'Reviewed documents',text:'Attached',attachments};
const canonical=new TextEncoder().encode(JSON.stringify(packet));
const hash=await sha256Hex(canonical), path=closingPacketPath(brokerage,deal,side,hash);
const log={side,payload_hash:hash,request_key:`closing/${deal}/${side}/${hash}`,payload:closingPacketMetadata(packet,path)};
function storage(){
 const objects=new Map();let downloads=0;
 const db={storage:{from(bucket){assert.equal(bucket,CLOSING_PACKET_BUCKET);return {async upload(p,body,opts){assert.equal(opts.upsert,false);if(objects.has(p))return {error:{code:'exists'}};objects.set(p,new Blob([body]));return {data:{path:p}}},async download(p){downloads++;return objects.has(p)?{data:objects.get(p)}:{error:{code:'missing'}}}}}}};
 return {db,objects,get downloads(){return downloads}};
}
test('three 3 MB attachments fit the mailbox limit and a compact delivery/audit record',async()=>{
 assert.equal(attachments.reduce((n,a)=>n+base64Bytes(a.content),0),9*1024*1024);
 assert.equal(base64Bytes('YQ=='),1);assert.equal(base64Bytes('YWI='),2);
 assert.ok(canonical.length>10*1024*1024);
 assert.ok(canonical.length<MAX_PACKET_BYTES);assert.equal(MAX_ATTACHMENTS_BYTES,10*1024*1024);
 assert.ok(JSON.stringify(log.payload).length<2000);
 assert.deepEqual(log.payload.attachments,attachments.map(a=>({filename:a.filename})));
 const {db}=storage();await storeClosingPacket(db,path,hash,canonical);
 assert.deepEqual(await readReviewedClosingPacket(db,log,brokerage,deal),packet);
});
test('immutable retry accepts identical storage object; corrupt blob fails closed',async()=>{
 const {db,objects}=storage();await storeClosingPacket(db,path,hash,canonical);await storeClosingPacket(db,path,hash,canonical);
 objects.set(path,new Blob(['tampered']));
 await assert.rejects(readReviewedClosingPacket(db,log,brokerage,deal),/integrity/);
 await assert.rejects(storeClosingPacket(db,path,hash,canonical),/storage unavailable/);
});
test('missing storage, cross-brokerage paths, changed metadata and oversize packets fail before send',async()=>{
 const st=storage();
 await assert.rejects(readReviewedClosingPacket(st.db,log,'cccccccc-cccc-4ccc-8ccc-cccccccccccc',deal),/reference/);
 assert.equal(st.downloads,0);
 await assert.rejects(readReviewedClosingPacket(st.db,log,brokerage,deal),/unavailable/);
 await storeClosingPacket(st.db,path,hash,canonical);
 await assert.rejects(readReviewedClosingPacket(st.db,{...log,payload:{...log.payload,subject:'altered'}},brokerage,deal),/metadata changed/);
 await assert.rejects(storeClosingPacket(st.db,path,hash,new Uint8Array(MAX_PACKET_BYTES+1)),/storage limit/);
});
test('legacy records remain compatible and no storage read is required',async()=>{
 const st=storage();assert.equal(await readReviewedClosingPacket(st.db,{payload:packet},brokerage,deal),packet);assert.equal(st.downloads,0);
});
test('edge and bridge retain manual confirmation, authorization, narrow lookup and duplicate protection',()=>{
 const edge=readFileSync(new URL('../supabase/functions/closing-packet/index.ts',import.meta.url),'utf8');
 const route=readFileSync(new URL('../app/api/rv-mail/brokerage/closing/route.ts',import.meta.url),'utf8');
 assert.ok(edge.indexOf("if(body.action==='preview')return reply")<edge.indexOf('await storeClosingPacket(db,path,hash,canonical)'));
 assert.ok(edge.indexOf('if(body.preview_hash!==hash)')<edge.indexOf('await storeClosingPacket(db,path,hash,canonical)'));
 assert.match(edge,/select\('status,provider_id'\)/);
 assert.match(edge,/payload:closingPacketMetadata\(payload,path\)/);
 assert.match(edge,/existing.data\?\.status==='accepted'/);
 assert.match(edge,/rpc\('rv230_can_prepare_closing',\{p_deal:d.id,p_actor:actorId\}\)/);
 assert.match(edge,/authorized.error\)return reply\([^\n]+503\)/);
 assert.match(edge,/authorized.data!==true\)return reply\([^\n]+403\)/);
 assert.match(route,/rpc\('rv230_can_prepare_closing',\{p_deal:d.data.id,p_actor:u.id\}\)/);
 assert.match(route,/admin.error\|\|authorized.error\)return reply\([^\n]+503\)/);
 assert.match(route,/admin.data!==true\|\|authorized.data!==true\)return reply\([^\n]+403\)/);
 assert.match(route,/eq\('created_by',u.id\)/);
 assert.match(route,/readReviewedClosingPacket\(s,log.data,id,d.data.id\)/);
 assert.match(route,/prior.data.status==='accepted'/);
 assert.match(route,/sendBrokerage\(u.id,id,mailbox.email,to,subject,body,requestId,attachments,html\?\{html,inlineLogo\}:undefined,\{existingMailId\}\)/);
});
