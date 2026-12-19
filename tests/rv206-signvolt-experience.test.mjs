import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {renderSignVoltMail} from '../lib/rv-signvolt-mail-206.ts';
import {normalizeSigner} from '../lib/rv-signvolt-contacts-206.ts';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const token='a'.repeat(64),key='signvolt-invite/123/'+createHash('sha256').update(token).digest('hex');
const url='https://realvolt.ca/sign/#token='+token;
const invitation=(link=url,message='Please review.')=>'Hello Alice <script>,\n\nsender@example.test has asked you to sign Contract.\n\n'+message+'\n\nOpen SignVolt:\n'+link+'\n\nA verification code will be sent to your email before you can view and sign. This request expires 2027-01-01T00:00:00Z.';
test('branded invitation verifies the exact token, escapes customer text and includes real link',()=>{
 const html=renderSignVoltMail(key,'Please sign: Contract',invitation(url,'<img src=x onerror=alert(1)>'));
 assert.match(html,/Review &amp; Sign/);assert.ok(html.includes(url));assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<script>|<img src=x/);
});
test('unsafe or mismatched links keep non-HTML fallback',()=>{
 for(const link of ['http://realvolt.ca/sign/#token='+token,'https://realvolt.ca.evil.test/sign/#token='+token,'https://user@realvolt.ca/sign/#token='+token,'https://realvolt.ca/sign/#token='+'b'.repeat(64),'https://realvolt.ca/other/#token='+token])assert.equal(renderSignVoltMail(key,'Please sign: Contract',invitation(link)),undefined);
});
test('verification code email has no link and escaped title',()=>{
 const html=renderSignVoltMail('signvolt-code/123/456','Your SignVolt verification code','Your code is 039482. It expires in 10 minutes.\n\nRequest: <Contract>\n\nIf you did not request this code, you can ignore this email.');
 assert.match(html,/039482/);assert.match(html,/10 minutes/);assert.match(html,/&lt;Contract&gt;/);assert.doesNotMatch(html,/href=/);
});
test('completed copy retains attachment description and both authenticated transports use HTML',()=>{
 assert.match(renderSignVoltMail('signvolt-complete/123/456','Completed: Contract','Hello Alice,\n\nEveryone has signed Contract. The completed PDF and signing activity certificate are attached.\n\nSignVolt by RealVolt'),/signing activity certificate/);
 for(const p of ['lib/rv-signvolt-outbound-182m.ts','lib/rv-signvolt-resend-182e.ts'])assert.match(read(p),/html:renderSignVoltMail\(key,subject,text\),attachments,idempotencyKey:key/);
});
test('normalizes one saved contact per profile and rejects malformed name/email',()=>{
 assert.deepEqual(normalizeSigner(' Alice Bains ',' ALICE@Example.test '),{name:'Alice Bains',email:'alice@example.test'});
 for(const email of ['','abc','a@@b.test','a b@c.test'])assert.throws(()=>normalizeSigner('Alice',email));
 assert.throws(()=>normalizeSigner('   ','a@b.test'));
});
test('signer popup is wired to an authenticated owner-scoped address book',()=>{
 const dialog=read('app/signvolt-signer-dialog.tsx'),builder=read('app/signvolt.tsx'),sql=read('supabase/206_private_signer_contacts.sql');
 assert.match(dialog,/showModal\(\)/);assert.match(dialog,/eq\('user_id',userId\)/);assert.match(dialog,/upsert\(\{user_id:userId,\.\.\.signer/);assert.match(dialog,/onConflict:'user_id,email'/);
 assert.match(builder,/<SignerDialog key=\{userId/);assert.match(builder,/setSignerDialog\(\{\}\)/);
 assert.match(sql,/PRIMARY KEY \(user_id, email\)/);assert.match(sql,/FORCE ROW LEVEL SECURITY/);assert.match(sql,/AS RESTRICTIVE/);assert.match(sql,/WITH CHECK \(user_id = \(SELECT auth.uid\(\)\)\)/);
});
test('public portal automatically requests code only after valid info; PDF still requires verified session',()=>{
 const portal=read('app/sign-portal.tsx'),edge=read('supabase/functions/signvolt/index.ts');
 assert.match(portal,/if\(started.current\)return/);
 assert.match(portal,/await call\('info',\{\},raw,''\)[\s\S]+await sendCode\(raw,receipt\)/);
 assert.match(portal,/await call\('verify_code',\{code\}\);setSession\(r.session\);await load\(r.session\)/);
 assert.match(edge,/if\(!session\|\|r.session_hash!==await hash\(session\)\|\|Date.parse\(r.session_expires_at\)<=Date.now\(\)\)/);
 assert.match(portal,/resendAt/);
});
