import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const load=(p,deps={})=>{const exports={};const js=ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(js,{exports,URL,Response,require:id=>{if(!(id in deps))throw Error(id);return deps[id]}});return exports;};
test('registration is controlled by database approval, not browser membership choice',()=>{
 const s=read('app/clerk-sso/sso-client.tsx'),page=read('app/register/membership-registration.tsx');
 assert.match(page,/plan&&\(invitation\|\|registrationInvite\|\|hasTicket\)&&<SignUp/);
 assert.ok(s.indexOf("rv189_registration_status")<s.indexOf("setEnrolling(true)"));
 assert.match(s,/admission.data.subject!==storedSubject/);
 assert.match(s,/setPlan\(admission.data.plan as Plan\)/);
 assert.match(s,/rv189_enroll/);
 assert.doesNotMatch(s,/\.rpc\('rv_clerk_enroll_186'/);
 const w=read('app/realvolt-workspace.tsx');
 assert.ok(w.indexOf("db.rpc('rv189_workspace_access')")<w.indexOf("const [a,b,membership]=await Promise.all"));
 assert.match(w,/action==='signup'&&membershipPilot/);
});
test('new platform invitation uses concise links without showing the ticket',()=>{
 const {renderRegistrationInvite}=load('lib/rv-registration-mail-189.ts');
 for(const plan of ['agent','brokerage']){
  const link='https://clerk.realvolt.ca/v1/tickets/accept?ticket='+'T'.repeat(1000)+'&x=1';
  const m=renderRegistrationInvite(plan,link);
  assert.equal([...m.html.matchAll(/href="/g)].length,2);
  assert.ok(m.html.includes(link.replace('&','&amp;')));
  assert.doesNotMatch(m.html,/>https?:\/\//);
  assert.ok(m.text.includes(link));
  assert.match(m.html,/Open invitation here/);
 }
});
test('platform registration email requires verified owner, exact DB reservation and one attempt',async()=>{
 const id='10000000-0000-4000-8000-000000000001',email='new@example.test';
 let allowed=false,claimed=false;const calls=[];
 const {POST}=load('app/api/rv-registration/invite/route.ts',{
  '@supabase/supabase-js':{createClient:()=>({rpc:async(name,args)=>{calls.push(name);if(name==='rv_platform_email_verified')return {data:allowed};if(name==='rv189_claim_registration_invite'){if(claimed)return {error:true};claimed=true;assert.equal(args.p_id,id);return {data:{id,email,plan:'brokerage'}}}throw Error(name)}})},
  '@clerk/nextjs/server':{createClerkClient:()=>({invitations:{getInvitationList:async()=>({data:[]}),createInvitation:async o=>{calls.push('clerk');assert.equal(o.emailAddress,email);assert.match(o.redirectUrl,/plan=brokerage&registration=1/);assert.equal(o.notify,false);return {emailAddress:email,url:'https://clerk.realvolt.ca/v1/tickets/accept?ticket=synthetic'}}}})},
  '@/lib/rv-clerk-production-183':{clerkMembershipPilotEnabled:()=>true},
  '@/lib/rv-mail-files-182n':{boundedJSON:async()=>({id,email:'attacker@example.test',plan:'agent'})},
  '@/lib/rv-mail-server':{db:()=>({rpc:async(name,args)=>{calls.push(name);assert.equal(args.p_status,'sent');return {data:true}}}),env:k=>k==='CLERK_SECRET_KEY'?'sk_live_example':'re_test'},
  '@/lib/rv-resend-server':{resendSystemIdentity:()=>({from:'notifications@realvolt.ca',name:'RealVolt'}),deliverResend:async m=>{calls.push('mail');assert.equal(m.to,email);assert.equal(m.idempotencyKey,'rv189/registration/'+id);return {status:'accepted',providerId:'test'}}},
  '@/lib/rv-registration-mail-189':{renderRegistrationInvite:(p,link)=>{assert.equal(p,'brokerage');assert.match(link,/ticket=synthetic/);return {subject:'Invite',text:'Test',html:'Test'}}}
 });
 const req={headers:{get:()=> 'Bearer synthetic'}};
 assert.equal((await POST(req)).status,403);assert.deepEqual(calls,['rv_platform_email_verified']);
 allowed=true;assert.equal((await POST(req)).status,200);
 assert.ok(calls.indexOf('rv189_claim_registration_invite')<calls.indexOf('clerk'));assert.ok(calls.indexOf('clerk')<calls.indexOf('mail'));
 assert.equal((await POST(req)).status,409);assert.equal(calls.filter(x=>x==='mail').length,1);
});
