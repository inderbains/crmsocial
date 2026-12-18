import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import vm from 'node:vm';
const read = p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const files=['proxy.ts','lib/rv-clerk-production-183.ts','app/register/layout.tsx','app/register/page.tsx','app/register/membership-registration.tsx','app/login/layout.tsx','app/login/page.tsx','app/login/branded-login.tsx','app/login/callback/page.tsx','app/workspace/page.tsx','app/workspace/clerk-logout.tsx','app/clerk-sso/page.tsx','app/clerk-sso/sso-client.tsx','components/rv-marketing/MarketingLanding.tsx'];
const prod={RV_CLERK_PRODUCTION_VERIFY:'true',NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_live_test',CLERK_SECRET_KEY:'sk_live_test',RV_CLERK_ORIGINAL_WORKSPACE_TEST:'true',RV_CLERK_EXISTING_TEST_DB_ENABLED:'true'};
const dev={NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY:'pk_test_dummy',CLERK_SECRET_KEY:'sk_test_dummy',RV_CLERK_PILOT_ENABLED:'true',RV_CLERK_PILOT_ORIGIN:'https://realvolt.ca',NEXT_PUBLIC_RV_CLERK_MAIN_LOGIN_PILOT:'true',RV_CLERK_WORKSPACE_BRIDGE_ENABLED:'true',RV_CLERK_LINK_PROBE_ENABLED:'true'};
function load(path,env,deps={},globals={}){
 const code=ts.transpileModule(read(path),{fileName:path,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,process:{env},URL,...globals,require:id=>{if(!(id in deps))throw Error('Unexpected import: '+id);return deps[id];}});return exports;
}
function auth(env){const pilot=load('lib/rv-clerk-pilot-181.ts',env),main=load('lib/rv-clerk-main-login-pilot.ts',env),production=load('lib/rv-clerk-production-183.ts',env);const routing=load('lib/rv-clerk-routing-183b.ts',env,{'./rv-clerk-pilot-181':pilot,'./rv-clerk-main-login-pilot':main});return {pilot,main,production,routing};}
function route(env,path,host='realvolt.ca'){
 const {pilot,production,routing}=auth(env);class MockResponse{constructor(body,options){this.body=body;this.status=options?.status;}static next(){return {type:'next'}}static redirect(url,status){return {type:'redirect',url:url.toString(),status,headers:new Map()}}}
 const {proxy}=load('proxy.ts',env,{'next/server':{NextResponse:MockResponse},'@clerk/nextjs/server':{clerkMiddleware:()=>()=>({type:'clerk'})},'./lib/rv-agent-site/routing':{rewriteAgentWebsite:()=>null},'./lib/rv-clerk-production-183':production,'./lib/rv-clerk-pilot-181':pilot,'./lib/rv-clerk-routing-183b':routing});
 return proxy({nextUrl:new URL('https://'+host+path),headers:new Map([['host',host]]),method:'GET'},{});
}
function loginPage(env){const {pilot,main,production,routing}=auth(env);const selfService=load('lib/rv-self-service-191.ts',env,{'./rv-clerk-production-183':production});const jsx=(type,props)=>({type,props});return load('app/login/page.tsx',env,{'react/jsx-runtime':{jsx,jsxs:jsx},'@clerk/nextjs':{ClerkProvider:'clerk-provider'},'@clerk/nextjs/server':{auth:async()=>{throw Error('Clerk must not be used for normal login')}},'next/navigation':{notFound:()=>{throw Error('not found')}},'../../lib/rv-clerk-pilot-181':pilot,'../../lib/rv-clerk-routing-183b':routing,'../../lib/rv-clerk-production-183':production,'../../lib/rv-self-service-191':selfService,'../../lib/rv-clerk-main-login-pilot':main,'../../components/rv-marketing/MarketingLanding':{default:'existing-email',__esModule:true},'../clerk-production/production-frame':{default:'production-frame',__esModule:true},'./branded-login':{default:'branded-login',__esModule:true},'../clerk-pilot/open-workspace/enter':{default:'dev-workspace',__esModule:true}}).default;}
test('all changed login sources transpile without syntax errors',()=>{for(const p of files){const r=ts.transpileModule(read(p),{fileName:p,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});assert.equal((r.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,p);}});
test('enabled branded login and canonical workspace initialize Clerk without requiring a Clerk session',()=>{for(const e of [{},prod])for(const p of ['/login','/login/','/login/?method=clerk&code=example','/workspace/','/accept-invitation/','/?rv_agent=activate'])assert.equal(route(e,p).type,'next',p);const env={...prod,RV_CLERK_OIDC_READY:'true'};for(const p of ['/login','/login/','/login/?method=clerk','/workspace/'])assert.equal(route(env,p).type,'clerk',p);for(const p of ['/login/?method=email','/accept-invitation/','/?rv_agent=activate'])assert.equal(route(env,p).type,'next',p);});
test('the explicitly configured development login and production verification retain their original middleware',()=>{assert.equal(route(dev,'/login/').type,'clerk');assert.equal(route(prod,'/clerk-production/').type,'clerk');assert.equal(route(prod,'/clerk-production/status/').type,'next');assert.equal(route({},'/clerk-production/').status,404);assert.equal(route(prod,'/register/').type,'redirect');});
test('public email login remains available without OIDC or development keys',async()=>{for(const e of [{},prod])for(const method of [undefined,'clerk']){const rendered=await loginPage(e)({searchParams:Promise.resolve({method})});assert.equal(rendered.type,'existing-email');assert.equal(rendered.props.loginOnly,true);assert.equal(rendered.props.clerkLoginHref,undefined);}});
test('Clerk option is enabled only with a configured provider and explicit pilot approval',async()=>{const env={...prod,RV_CLERK_OIDC_READY:'true'};assert.equal(auth(env).production.originalWorkspaceLoginEnabled(),true);for(const k of ['RV_CLERK_OIDC_READY','RV_CLERK_PRODUCTION_VERIFY','RV_CLERK_ORIGINAL_WORKSPACE_TEST','RV_CLERK_EXISTING_TEST_DB_ENABLED'])assert.equal(auth({...env,[k]:'false'}).production.originalWorkspaceLoginEnabled(),false);for (const method of [undefined,'clerk']) {const r=await loginPage(env)({searchParams:Promise.resolve({method})});assert.equal(r.type,'clerk-provider');assert.equal(r.props.children.type,'production-frame');assert.equal(r.props.children.props.children.type,'branded-login');}const recovery=await loginPage(env)({searchParams:Promise.resolve({method:'email'})});assert.equal(recovery.type,'existing-email');assert.equal(recovery.props.clerkLoginHref,undefined);});
test('existing invitation and managed Resend delivery contracts remain intact',()=>{const edge=read('supabase/functions/agent-office/index.ts'),home=read('app/page.tsx'),invite=read('app/accept-invitation/page.tsx'),mail=read('lib/rv-system-mail-182g.ts'),sign=read('supabase/functions/signvolt/index.ts');assert.match(edge,/inviteUrl\.searchParams\.set\('rv_agent','activate'\)/);assert.match(edge,/inviteUrl\.hash=new URLSearchParams\(\{token_hash:hash\}\)/);assert.match(home,/q\.get\('rv_agent'\)==='activate'/);assert.match(edge,/action:'managed-agent-invite'/);assert.match(invite,/normal\.auth\.signInWithPassword/);assert.match(invite,/rv_accept_invitation/);assert.match(invite,/getUser\(\)/);assert.match(mail,/deliverResend/);assert.match(mail,/RESEND_API_KEY/);assert.match(mail,/rv182g_reserve_brokerage/);assert.match(sign,/managed-signvolt-v2-lookup/);});

test('dedicated OAuth callback stays gated and independent of query parameters',()=>{
 const env={...prod,RV_CLERK_OIDC_READY:'true'};
 assert.equal(route(env,'/login/callback/?code=example').type,'next');
 assert.equal(route(env,'/login/callback/').type,'next');
 assert.equal(route(prod,'/login/callback/').status,404);
 const source=read('app/clerk-sso/sso-client.tsx');
 assert.match(source,/const CALLBACK = '\/login\/callback\/'/);
 assert.match(source,/redirectTo: `\$\{ORIGIN\}\$\{CALLBACK\}`/);
 assert.match(source,/entryPath === CALLBACK && \(!initiated \|\| !q.get\('code'\)\)/);
 assert.match(source,/hash.has\('error'\)/);
 assert.match(source,/window.location.replace\('\/workspace\/'\)/);
});

test('branded sign-in precedes the automatic workspace exchange',()=>{
 const source=read('app/clerk-sso/sso-client.tsx');
 assert.match(source,/const autoStart = entryPath === '\/login\/'/);
 assert.match(source,/if \(autoStart && ready && !complete && !running.current\) void start\(\)/);
 assert.match(source,/!autoStart && ready && !complete/);
 assert.match(source,/href="\/login\/\?method=email"/);
 const branded=read('app/login/branded-login.tsx');
 assert.match(branded,/<SignIn routing="hash"/);
 assert.ok(branded.indexOf('if (isSignedIn)') < branded.indexOf('<ClerkSsoTest'));
 assert.match(branded,/userId !== OIDC_TEST_SUBJECT/);
 assert.match(source,/autoStart && initiated && !q.has\('code'\) && !window.location.hash/);
});

test('production Clerk logout is scoped to approved account and current browser session',()=>{
 const guard=load('lib/rv-clerk-oidc-logout.ts',{});
 assert.equal(guard.oidcLogoutAccount(guard.OIDC_TEST_UID,'pk_live_example'),true);
 assert.equal(guard.oidcLogoutAccount(guard.OIDC_TEST_UID,'pk_test_example'),false);
 assert.equal(guard.oidcLogoutAccount('other-account','pk_live_example'),false);
 assert.equal(guard.clerkLogoutAction(guard.OIDC_TEST_SUBJECT,'sess_test'),'end-session');
 assert.equal(guard.clerkLogoutAction('other-account','sess_test'),'mismatch');
 assert.equal(guard.clerkLogoutAction(guard.OIDC_TEST_SUBJECT,null),'mismatch');
 assert.equal(guard.clerkLogoutAction(null,null),'signed-out');
 const workspace=read('app/realvolt-workspace.tsx');
 const logout=workspace.slice(workspace.indexOf('async function signOut()'),workspace.indexOf('const navigate=',workspace.indexOf('async function signOut()')));
 assert.ok(logout.indexOf('await getSupabase()!.auth.signOut') < logout.indexOf("window.location.replace('/clerk-production/sign-out/')"));
 assert.match(logout,/if\(error\)throw error;/);
 const finish=read('app/clerk-production/sign-out/finish.tsx');
 assert.match(finish,/await clerk.signOut\(\{sessionId,redirectUrl:'\/'\}\)/);
 assert.match(finish,/action === 'mismatch'/);
 assert.match(finish,/sessionStorage.getItem\(OIDC_LOGOUT_PENDING\) === '1'/);
 for(const p of ['app/clerk-production/sign-out/page.tsx','app/clerk-production/sign-out/finish.tsx','lib/rv-clerk-oidc-logout.ts']){
  const r=ts.transpileModule(read(p),{fileName:p,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}});
  assert.equal((r.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error).length,0,p);
 }
});

test('ordinary logout returns home and old workspace login logo links home',()=>{
 const source=read('app/realvolt-workspace.tsx');
 const logout=source.slice(source.indexOf('async function signOut()'),source.indexOf('const navigate=',source.indexOf('async function signOut()')));
 assert.match(logout,/window.location.replace\('\/'\);/);
 assert.match(source,/<a className="logo" href="\/" aria-label="RealVolt homepage"/);
});

test('logout hides the legacy sign-in form and only displays recovery controls on failure',()=>{
 const workspace=read('app/realvolt-workspace.tsx');
 const logout=workspace.slice(workspace.indexOf('async function signOut()'),workspace.indexOf('const navigate=',workspace.indexOf('async function signOut()')));
 assert.ok(logout.indexOf('setSigningOut(true)') < logout.indexOf('await getSupabase()!.auth.signOut'));
 assert.match(logout,/signOutRunning.current=false;setSigningOut\(false\)/);
 const pendingView=workspace.indexOf('if(signingOut)return');
 const legacyForm=workspace.indexOf('if(!user)return <div className="auth">');
 assert.ok(pendingView>=0 && legacyForm>pendingView);
 const finish=read('app/clerk-production/sign-out/finish.tsx');
 assert.match(finish,/if \(!needsAction\) return <p role="status"/);
 assert.match(finish,/setNeedsAction\(true\)/);
});

test('successful sign-in has only a minimal transition and automatic workspace navigation',()=>{
 const source=read('app/clerk-sso/sso-client.tsx');
 assert.match(source,/if \(busy \|\| complete \|\| \(autoStart && ready\)\) return <p role="status"/);
 assert.doesNotMatch(source,/Open original RealVolt workspace/);
 assert.match(source,/window.location.replace\('\/workspace\/'\)/);
 assert.match(source,/setReady\(false\);\s*setMessage\(e instanceof Error/);
 assert.match(source,/user.id !== UID/);
});

test('workspace logout uses the prepared matching Clerk browser session or falls back safely',async()=>{
 const guard=load('lib/rv-clerk-oidc-logout.ts',{});
 const jsx=(type,props)=>({type,props});
 const exercise=async({user,session,loaded=true,fail=false})=>{
  const calls=[];
  const clerk={loaded,user,session,signOut:async opts=>{calls.push(['signOut',opts.sessionId,opts.redirectUrl]);if(fail)throw Error('network');}};
  const mod=load('app/workspace/clerk-logout.tsx',{},{
   'react/jsx-runtime':{jsx,jsxs:jsx},react:{useCallback:fn=>fn},
   '@clerk/nextjs':{useAuth:()=>({isLoaded:loaded}),useClerk:()=>clerk},
   '../realvolt-workspace':{default:'workspace',__esModule:true},
   '../../lib/rv-clerk-oidc-logout':guard
  },{window:{location:{replace:url=>calls.push(['navigate',url])}},sessionStorage:{removeItem:()=>{}}});
  const ok=await mod.default().props.finishClerkLogout();
  return {ok,calls};
 };
 const active={user:{id:guard.OIDC_TEST_SUBJECT},session:{id:'sess_example'}};
 assert.deepEqual(await exercise(active),{ok:true,calls:[['signOut','sess_example','/'],['navigate','/']]});
 assert.deepEqual(await exercise({...active,fail:true}),{ok:false,calls:[['signOut','sess_example','/']]});
 assert.deepEqual(await exercise({...active,user:{id:'other'}}),{ok:false,calls:[]});
 assert.deepEqual(await exercise({...active,loaded:false}),{ok:false,calls:[]});
 assert.deepEqual(await exercise({user:null,session:null}),{ok:true,calls:[['navigate','/']]});
 const workspace=read('app/realvolt-workspace.tsx');
 const logout=workspace.slice(workspace.indexOf('async function signOut()'),workspace.indexOf('const navigate=',workspace.indexOf('async function signOut()')));
 assert.ok(logout.indexOf('await getSupabase()!.auth.signOut') < logout.indexOf('await finishClerkLogout(expectedSubject)'));
 assert.ok(logout.indexOf('await finishClerkLogout(expectedSubject)') < logout.indexOf("window.location.replace('/clerk-production/sign-out/')"));
});

test('Clerk registration route is restricted to explicit membership gate and legacy fallback is preserved',()=>{
 const base={...prod,RV_CLERK_OIDC_READY:'true'};
 const env={...base,RV_CLERK_MEMBERSHIP_PILOT:'true'};
 assert.equal(route(base,'/register/?plan=agent').url,'https://realvolt.ca/?rv_legacy_signup=1');
 assert.equal(route(base,'/register/?plan=brokerage').url,'https://realvolt.ca/?rv_brokerage=register');
 assert.equal(route(env,'/register/?plan=agent').type,'clerk');
 assert.equal(route(env,'/register/?plan=brokerage').type,'clerk');
 assert.equal(route(prod,'/register/?plan=agent').url,'https://realvolt.ca/?rv_legacy_signup=1');
 assert.equal(route(prod,'/register/?plan=brokerage').url,'https://realvolt.ca/?rv_brokerage=register');
 assert.equal(route(env,'/?rv_brokerage=activate').type,'next');
 assert.equal(route(env,'/?rv_legacy_signup=1').url,'https://realvolt.ca/register/?plan=agent');
 assert.equal(route(env,'/?rv_brokerage=register').url,'https://realvolt.ca/register/?plan=brokerage');
 assert.equal(route(env,'/?rv_agent=activate').type,'next');
 const registration=read('app/register/membership-registration.tsx');
 assert.match(registration,/<SignUp routing="hash"/);
 assert.match(registration,/Membership activation is not yet available/);
 assert.doesNotMatch(registration,/\.rpc\(|\.auth\.signUp\(|\.insert\(/);
 const landing=read('components/rv-marketing/MarketingLanding.tsx');
 assert.match(landing,/window.location.assign\('\/register\/\?plan='/);
});

test('membership pilot requires an explicit separate opt-in',()=>{
 const env={...prod,RV_CLERK_OIDC_READY:'true'};
 assert.equal(auth(env).production.clerkMembershipPilotEnabled(),false);
 assert.equal(auth({...env,RV_CLERK_MEMBERSHIP_PILOT:'true'}).production.clerkMembershipPilotEnabled(),true);
 assert.equal(auth({...env,RV_CLERK_OIDC_READY:'false',RV_CLERK_MEMBERSHIP_PILOT:'true'}).production.clerkMembershipPilotEnabled(),false);
});
test('new enrollment has isolated session and exact provider identity check',()=>{
 const s=read('app/clerk-sso/sso-client.tsx');
 assert.match(s,/storageKey:'rv-clerk-membership-186'/);
 assert.match(s,/status.data\?\.subject!==storedSubject/);
 assert.match(s,/rv_clerk_membership_status_186/);
 assert.match(s,/rv189_registration_status/);
 assert.match(s,/rv189_enroll/);
 assert.doesNotMatch(s,/\.rpc\('rv_clerk_enroll_186'/);
 assert.match(s,/rv_clerk_accept_invitation_186/);
 assert.match(s,/saved.data.user\?\.id!==uid/);
 assert.match(s,/p_expected:invite/);
 assert.match(s,/invite&&\(!agree\|\|!agreement\)/);
 assert.match(s,/p_agreement:agreement!\.id,p_agreed:agree/);
});
test('membership SQL derives user and identity, preserves brokerage eligibility and exact reserved invitation',()=>{
 const sql=read('supabase/186_clerk_membership_enrollment.sql');
 assert.match(sql,/WHERE id=auth.uid\(\) FOR UPDATE/);
 assert.match(sql,/i.provider='custom:clerk-realvolt'/);
 assert.match(sql,/i.identity_data->>'email_verified'='true'/);
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/public.rv_brokerage_eligible_093\(u.email\)/);
 assert.match(sql,/public.rv_register_brokerage_091\(p_name,a,u.email\)/);
 assert.match(sql,/rv_platform_private.invite_identity_ok_092\(u.id,p.id\)/);
 assert.match(sql,/actual IS DISTINCT FROM p_expected/);
 assert.match(sql,/VALUES\(u.id,p.brokerage_id,'agent'\)/);
 assert.doesNotMatch(sql,/UPDATE auth.users|DISABLE ROW LEVEL SECURITY|DELETE FROM/);
});
test('new member logout uses only the exact Clerk identity',()=>{
 const guard=load('lib/rv-clerk-oidc-logout.ts',{});
 const user={email_confirmed_at:'confirmed',identities:[{provider:'custom:clerk-realvolt',id:'user_NewMember',identity_data:{sub:'user_NewMember'}}]};
 assert.equal(guard.membershipLogoutSubject(user),'user_NewMember');
 assert.equal(guard.membershipLogoutSubject({...user,email_confirmed_at:undefined}),undefined);
 assert.equal(guard.membershipLogoutSubject({...user,identities:[]}),undefined);
 assert.equal(guard.clerkLogoutAction('user_NewMember','sess_new','user_NewMember'),'end-session');
 assert.equal(guard.clerkLogoutAction('user_Other','sess_new','user_NewMember'),'mismatch');
});

test('Clerk invitation link is issued only after existing brokerage authorization and delivered by Resend',()=>{
 const s=read('lib/rv-system-mail-182g.ts');
 assert.ok(s.indexOf("rv182g_reserve_brokerage")<s.indexOf("clerk.invitations.createInvitation"));
 assert.match(s,/if\(clerkMembershipPilotEnabled\(\)\)/);
 assert.match(s,/rv_invitation_preflight_092/);
 assert.match(s,/rv_invite_profile!==profile/);
 assert.match(s,/notify:false,ignoreExisting:false/);
 assert.match(s,/deliverResend\(\{from:transport\.from,name:transport\.name,to,subject,text:rendered\.text,html:rendered\.html/);
 assert.match(s,/rv188_reserve_custom_invite/);
});

test('invitation retries reuse only exact reserved agent identity and cannot silently create an independent membership',()=>{
 const mail=read('lib/rv-system-mail-182g.ts'),page=read('app/register/page.tsx'),registration=read('app/register/membership-registration.tsx'),sso=read('app/clerk-sso/sso-client.tsx');
 assert.ok(mail.indexOf("rv_invitation_preflight_092")<mail.indexOf("getInvitationList"));
 assert.match(mail,/status:'pending'/);
 assert.match(mail,/rv_invite_profile===profile&&i.publicMetadata\?\.rv_invite_uid===String\(pre.data\)/);
 assert.match(mail,/sameEmail.length>1/);
 assert.match(mail,/bound\[0\]\|\|await clerk.invitations.createInvitation/);
 assert.match(mail,/invited=1&profile=/);
 assert.match(page,/invitationProfile/);
 assert.match(registration,/invitation&&hasTicket&&isSignedIn/);
 assert.match(registration,/invitationProfile=\{invitationProfile\}/);
 assert.match(sso,/requestedInvite&&\(status.data.state!=='invited'\|\|status.data.terms\?\.id!==requestedInvite\)/);
 assert.match(sso,/rv_clerk_accept_invitation_186/);
});


test('brokerage invitation server logs only safe stage and status, and never sends on Clerk failure',async()=>{
 const owner='11111111-1111-4111-8111-111111111111',profile='22222222-2222-4222-8222-222222222222',request='33333333-3333-4333-8333-333333333333',reserved='44444444-4444-4444-8444-444444444444';
 const email='agent@example.test',ticket='https://clerk.realvolt.ca/invite?ticket=private-test';
 async function attempt({secret='sk_live_example',failure=false,reuse=false}={}){
  const logs=[],calls=[];
  const chain={select(){return this},eq(){return this},single:async()=>({data:{id:profile,brokerage_id:owner,email,status:'Invited',user_id:null}}),update(){return this},maybeSingle:async()=>({data:{id:request}})};
  const store={from:()=>chain,auth:{admin:{getUserById:async id=>({data:{user:id===owner?{email_confirmed_at:'confirmed'}:{email,app_metadata:{rv_invite_profile:profile}}}})}},rpc:async name=>({data:name==='rv_invitation_preflight_092'?reserved:request})};
  const issued={url:ticket,emailAddress:email,publicMetadata:{rv_invite_profile:profile,rv_invite_uid:reserved}};
  const {managedSystem}=load('lib/rv-system-mail-182g.ts',{CLERK_SECRET_KEY:secret},{
   './rv-mail-server':{db:()=>store,emailOK:()=>true,env:()=> 're_example'},
   '@clerk/nextjs/server':{createClerkClient:opts=>{assert.equal(opts.secretKey,secret);return {invitations:{
    getInvitationList:async()=>{calls.push('list');if(failure)throw Object.assign(new Error(ticket),{status:401});return {data:reuse?[issued]:[]};},
    createInvitation:async opts=>{calls.push('create');assert.equal(opts.notify,false);assert.equal(opts.publicMetadata.rv_invite_uid,reserved);return issued;}
   }}}},
   './rv-clerk-production-183':{clerkMembershipPilotEnabled:()=>true},
   './rv-onboarding-mail-188':{onboardingBrand:async()=>({name:'Test Brokerage',color:'#193e32',logo:'',mime:''}),onboardingTransport:async()=>({from:'notifications@realvolt.ca',name:'Test Brokerage via RealVolt',key:'re_example',domain:'realvolt.ca',custom:false})},
   './rv-onboarding-brand-188':load('lib/rv-onboarding-brand-188.ts',{}),
   './rv-resend-server':{resendSystemIdentity:()=>({from:'notifications@realvolt.ca',name:'RealVolt'}),deliverResend:async m=>{calls.push('send');assert.ok(m.text.includes(ticket));assert.ok(m.subject.includes('Test Brokerage'));return {status:'accepted',providerId:'mail_test'}}}
  },{console:{error:(...args)=>logs.push(args)},Response,fetch:async()=>{throw Error('unexpected fetch')}});
  const work=managedSystem({action:'managed-agent-invite',profileId:profile,to:email,body:'Invitation',requestId:request},owner);
  if(failure||secret.includes('…'))await assert.rejects(work,/Invitation delivery unconfirmed/);
  else assert.equal((await work).status,200);
  return {logs,calls};
 }
 assert.deepEqual(await attempt({failure:true}),{logs:[['[RV_INVITE_12]','clerk-list-invitations',401]],calls:['list']});
 assert.deepEqual(await attempt({secret:'sk_live_example…'}),{logs:[['[RV_INVITE_12]','clerk-server-key','no-http-status']],calls:[]});
 assert.deepEqual(await attempt(),{logs:[],calls:['list','create','send']});
 assert.deepEqual(await attempt({reuse:true}),{logs:[],calls:['list','send']});
});
