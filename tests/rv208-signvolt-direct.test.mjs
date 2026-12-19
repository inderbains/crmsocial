import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {stripTypeScriptTypes} from 'node:module';
import {rememberedMarkKey,readRememberedMarks,updateRememberedMark,sameSignerName} from '../lib/rv-signvolt-remembered-208.ts';
import {renderSignVoltMail} from '../lib/rv-signvolt-mail-206.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const digest=s=>createHash('sha256').update(s).digest('hex');
const token='a'.repeat(64);
let handler;
globalThis.Deno={serve:fn=>{handler=fn},env:{get:()=>undefined}};
let edge=read('supabase/functions/signvolt/index.ts')
 .replace("import {mailBridge} from '../_shared/rv-mail-bridge.ts';","const mailBridge=async()=>{throw new Error('unexpected email')};")
 .replace("import {createClient} from '@supabase/supabase-js';","const createClient=()=>globalThis.__rv208DB;")
 .replace("import {PDFDocument} from 'pdf-lib';","const PDFDocument={};")
 .replace("import {sha256,validateFields,validateValues,paintPDF,consentText} from '../_shared/signvolt/pdf.mjs';","const sha256=async(v)=>globalThis.__rv208hash(v),validateFields=()=>{},validateValues=()=>{},paintPDF=async()=>new Uint8Array(),consentText='Consent required';")
 .replace("import {textPDF} from '../_shared/pdf.mjs';","const textPDF=async()=>new Uint8Array();")
 .replace("import {activityCertificatePDF} from '../_shared/signvolt/certificate.mjs';","const activityCertificatePDF=async()=>new Uint8Array();");
globalThis.__rv208hash=v=>createHash('sha256').update(v).digest('hex');
await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(edge,{mode:'transform'})).toString('base64'));
function setup(){
 const state={rpc:[],urls:0,allow:true,env:{id:'e',status:'Sent',title:'Test',sender_email:'sender@example.test',expires_at:'2099-01-01',fields:[{id:'mine',recipient_id:'r'},{id:'other',recipient_id:'other'}],prepared_path:'test.pdf'},recipient:{id:'r',envelope_id:'e',name:'Alice',email:'alice@example.test',status:'Invited',token_hash:digest(token),session_hash:null,session_expires_at:null}};
 globalThis.__rv208DB={
  from(table){const filters={};const q={select:()=>q,eq:(k,v)=>{filters[k]=v;return q},single:async()=>table==='sign_recipients'?(filters.token_hash===state.recipient.token_hash?{data:state.recipient,error:null}:{data:null,error:true}):{data:state.env,error:null},maybeSingle:async()=>({data:null,error:null}),order:async()=>({data:[state.recipient],error:null})};return q},
  rpc:async(name,args)=>{state.rpc.push({name,args});if(name==='sign_open_link'&&state.allow&&args.invitation_hash===state.recipient.token_hash){state.recipient.session_hash=args.new_session_hash;state.recipient.session_expires_at='2099-01-01';return {data:true,error:null}}if(name==='rv209_document_opened'&&args.p_invitation_hash===state.recipient.token_hash&&args.p_session_hash===state.recipient.session_hash)return {data:true,error:null};return {data:false,error:null}},
  storage:{from:()=>({createSignedUrl:async()=>{state.urls++;return {data:{signedUrl:'https://example.test/private.pdf'},error:null}}})}
 };
 return state;
}
function req(action,extra={}){return handler(new Request('https://example.test/signvolt',{method:'POST',body:JSON.stringify({action,token,...extra})}))}
test('valid private invitation opens a role-scoped session, no email sent and PDF requires that session',async()=>{
 const s=setup();
 assert.equal((await req('load')).status,403);assert.equal(s.urls,0);
 const opened=await req('open_link');assert.equal(opened.status,200);
 const {session}=await opened.json();assert.match(session,/^[a-f0-9]{64}$/);
 assert.deepEqual(s.rpc.map(x=>x.name),['sign_open_link']);
 assert.equal(s.rpc[0].args.invitation_hash,digest(token));assert.equal(s.rpc[0].args.new_session_hash,digest(session));
 const file=await req('load',{session});assert.equal(file.status,200);assert.equal(s.urls,1);
 assert.deepEqual((await file.json()).fields,[{id:'mine',recipient_id:'r'}]);
});
test('unrecognized, expired, or ineligible invitation cannot issue a session',async()=>{
 const s=setup();
 assert.equal((await req('open_link',{token:'b'.repeat(64)})).status,403);assert.equal(s.rpc.length,0);
 s.allow=false;assert.equal((await req('open_link')).status,403);assert.equal(s.urls,0);
 s.allow=true;s.env.expires_at='2000-01-01';assert.notEqual((await req('open_link')).status,200);assert.equal(s.rpc.length,1);
});
test('remembered marks are device-local, email-specific, explicitly opted in, and removable',async()=>{
 const backing=new Map(),store={getItem:k=>backing.get(k)??null,setItem:(k,v)=>backing.set(k,v),removeItem:k=>backing.delete(k)};
 const a=await rememberedMarkKey(' ALICE@example.test '),b=await rememberedMarkKey('bob@example.test');
 assert.notEqual(a,b);assert.equal(a,await rememberedMarkKey('alice@example.test'));assert.ok(!a.includes('alice'));
 assert.equal(updateRememberedMark(store,a,'Alice Bains','signature','Alice Bains',false),null);assert.equal(backing.size,0);
 const first=updateRememberedMark(store,a,'Alice Bains','signature','Alice Bains',true);
 assert.deepEqual(first,{name:'Alice Bains',signature:'Alice Bains'});assert.equal(readRememberedMarks(store,b),null);
 updateRememberedMark(store,a,' Alice Bains ','initials','AB',true);assert.equal(readRememberedMarks(store,a).initials,'AB');
 assert.ok(sameSignerName('alice bains',' Alice   Bains '));assert.ok(!sameSignerName('Ravi','Alice Bains'));
 updateRememberedMark(store,a,'Alice Bains','signature','Alice Bains',false);assert.equal(readRememberedMarks(store,a).signature,undefined);
 store.removeItem(a);assert.equal(readRememberedMarks(store,a),null);
});
test('new branded invitation says direct link, not verification code, and respects the token hash',()=>{
 const url='https://realvolt.ca/sign/#token='+token;
 const text='Hello Alice,\n\nTest request.\n\nOpen SignVolt:\n'+url+'\n\nOpen your private invitation link to review and sign. Do not forward this link. This request expires 2027-01-01T00:00:00Z.';
 const html=renderSignVoltMail('signvolt-invite/r/'+digest(token),'Please sign: Test',text);
 assert.match(html,/Review &amp; Sign/);assert.match(html,/Do not forward/);assert.doesNotMatch(html,/six-digit code/);
 assert.equal(renderSignVoltMail('signvolt-invite/r/'+digest('wrong'),'Please sign: Test',text),undefined);
});
test('audit distinguishes invitation access from actual OTP verification and signing is never automatic',()=>{
 const portal=read('app/sign-portal.tsx'),pad=read('app/signature-pad.tsx'),sql=read('supabase/208_signvolt_direct_link.sql'),edgeSource=read('supabase/functions/signvolt/index.ts');
 assert.match(sql,/r.token_hash IS DISTINCT FROM invitation_hash/);assert.match(sql,/FOR UPDATE/);
 assert.doesNotMatch(sql,/verified_at\s*=/);
 assert.match(sql,/otp_verified',false/);
 assert.match(read('supabase/functions/_shared/signvolt/certificate.mjs'),/\['Email code verified',r.verified_at\?timestamp\(r.verified_at\):'Not performed'\]/);
 assert.match(portal,/if\(mark&&!values\[f.id\]\)\{\s*setValues/);
 assert.match(portal,/await call\('submit',\{legal_name:name,values,consent\}\)/);
 assert.match(pad,/Remember this \{kind\} on this device/);
});

test('document-opened report requires the session and uses only its server-resolved recipient',async()=>{
 const s=setup();
 assert.equal((await req('document_opened')).status,403);assert.equal(s.rpc.length,0);
 const {session}=await (await req('open_link')).json();
 assert.equal((await req('document_opened',{session:'incorrect'})).status,403);
 assert.equal(s.rpc.length,1);
 const response=await req('document_opened',{session,recipient:'not-mine'});
 assert.equal(response.status,200);assert.equal((await response.json()).recorded,true);
 assert.deepEqual(s.rpc[1],{name:'rv209_document_opened',args:{p_recipient:'r',p_invitation_hash:digest(token),p_session_hash:digest(session)}});
});
