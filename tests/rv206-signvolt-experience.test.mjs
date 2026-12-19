import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {renderSignVoltMail} from '../lib/rv-signvolt-mail-206.ts';
import {findSavedSigners,normalizeSigner} from '../lib/rv-signvolt-contacts-206.ts';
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

test('saved signers stay hidden until a name is typed, and results match by name only',()=>{
 const contacts=[{name:'Marie Alice',email:'marie@example.test'},{name:'Alice Bains',email:'alice@example.test'},{name:'José Bains',email:'jose@example.test'},{name:'Ravi Singh',email:'ravi@example.test'}];
 assert.deepEqual(findSavedSigners(contacts,'   '),[]);
 assert.deepEqual(findSavedSigners(contacts,'ALI').map(c=>c.name),['Alice Bains','Marie Alice']);
 assert.deepEqual(findSavedSigners(contacts,'bains jose').map(c=>c.email),['jose@example.test']);
 assert.deepEqual(findSavedSigners(contacts,'example.test'),[]);
 assert.deepEqual(findSavedSigners(contacts,'alice',['ALICE@example.test']).map(c=>c.email),['marie@example.test']);
 assert.equal(findSavedSigners(Array.from({length:12},(_,i)=>({name:'Alice '+i,email:i+'@example.test'})),'Alice').length,6);
});
test('minimal popup offers an on-demand accessible autocomplete rather than a permanent contact list',()=>{
 const dialog=read('app/signvolt-signer-dialog.tsx');
 assert.doesNotMatch(dialog,/My saved signers|Search my saved signers|sv206-privacy|Add & save signer/);
 assert.match(dialog,/role="combobox"/);
 assert.match(dialog,/showMatches&&<div id="sv206-name-options"/);
 assert.match(dialog,/setName\(contact.name\);setEmail\(contact.email\);setSuggesting\(false\)/);
 assert.match(dialog,/e.key==='ArrowDown'/);
 assert.match(dialog,/e.key==='Enter'&&showMatches&&activeIndex>=0/);
 assert.match(dialog,/setName\(e.target.value\);setSuggesting\(true\)/);
});
