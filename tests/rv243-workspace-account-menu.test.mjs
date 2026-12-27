import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const workspace = read('app/realvolt-workspace.tsx');
const header = read('app/workspace-account-menu-243.tsx');
const css = read('app/workspace-layout-243.css');
const helpers = new Function(stripTypeScriptTypes(read('lib/workspace-header-243.ts').replace(/^export /gm, '')) + '\nreturn {workspaceInitials, ownWorkspaceMediaPath, workspaceOfficeLogo}')();

test('home uses the existing RealVolt logo, does not show breadcrumbs or a global connect button, and retains a three-column desktop launcher', () => {
  const markup = workspace.match(/<header className="rv-app-header">([\s\S]*?)<\/header>/)[1];
  assert.match(markup, /noShellSidebar\?<><button className="rv-app-brand"[^>]+>/);
  assert.match(markup, /<RealVoltLogo size="small"\/>/);
  assert.match(markup, /\{!onHome&&<div className="crumb">/);
  assert.doesNotMatch(markup, /Connect account/);
  assert.match(css, /\.rv-workspace-launcher \.hub-grid \{ grid-template-columns: repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(css, /@media \(max-width: 940px\) \{\s*\.rv-workspace-launcher \.hub-grid \{ grid-template-columns: repeat\(2,/);
  assert.match(css, /@media \(max-width: 380px\) \{\s*\.rv-workspace-launcher \.hub-grid \{ grid-template-columns: 1fr/);
});

test('profile menu invokes exactly the existing navigation and sign-out callbacks', () => {
  assert.match(workspace, /<WorkspaceAccountMenu key=\{user.id\} userId=\{user.id\}[^\n]+onProfile=\{\(\)=>navigate\('My profile & billing'\)\} onSignOut=\{signOut\}/);
  assert.match(workspace, /if\(signOutRunning.current\|\|!allowNavigation\(\)\)return/);
  assert.match(header, /closeAnd\(onProfile\)/);
  assert.match(header, /closeAnd\(onSignOut\)/);
  assert.match(header, /aria-expanded=\{open\} aria-controls=\{menuId\}/);
  assert.match(header, /hidden=\{!open\}/);
  assert.match(header, /event.key === 'Escape'/);
  assert.match(header, /trigger.current\?\.focus\(\)/);
  assert.match(header, /document.addEventListener\('pointerdown', outside\)/);
});

test('connected accounts link uses the existing Email Centre route; social connections remain accessible', () => {
  const pageNav = workspace.match(/const pageNav=(.*?);\n/)[1];
  const open = workspace.match(/function openAppNav\(item:string\)\{([\s\S]*?)\n \}/)[1];
  const actions = [];
  new Function('page','inSocial','item','navigate','navigateSection','const pageNav='+pageNav+';'+open.replace(' as Page',''))('My profile & billing',false,'Connected Email Accounts',x=>actions.push(x),()=>{throw Error('must use existing route')});
  assert.deepEqual(actions, ['Email Centre']);
  assert.match(workspace, /const pages=\[[^\n]*'Connections'/);
  assert.match(workspace, /page==='Connections'&&<MetaConnections/);
});

test('headshot and brokerage branding are display-only and scoped to the signed-in user', () => {
  assert.match(header, /from\('agent_workspace_profiles'\)\.select\('full_name,headshot_path,logo_path'\)\.eq\('user_id', userId\)/);
  assert.match(header, /from\('brokerage_members'\)\.select\('brokerage_id,brokerages\(name\)'\)\.eq\('user_id', userId\)/);
  assert.match(header, /if \(isBrokerageAdmin && member\?\.brokerage_id\) \{\s*const brand = await db.rpc\('rv188_brand_get'/);
  assert.match(header, /if \(!live \|\| request !== sequence\) return/);
  assert.match(header, /realvolt:agent-marketing-profile-updated/);
  assert.ok(header.indexOf('className="rv-header-brokerage"') < header.indexOf('className="rv-header-account"'));
  assert.match(header, /logo: member\?\.brokerage_id \? agentMediaUrl/);
  assert.doesNotMatch(header, /\.(upsert|insert|delete|update)\(/);
});

test('initials are a safe fallback and media must belong to the existing owner', () => {
  assert.equal(helpers.workspaceInitials('Rabaab Bains'), 'RB');
  assert.equal(helpers.workspaceInitials('inder@example.com'), 'IN');
  assert.equal(helpers.workspaceInitials(' '), 'RV');
  assert.equal(helpers.ownWorkspaceMediaPath('owner', 'owner/headshot_path/headshot.webp'), 'owner/headshot_path/headshot.webp');
  for (const p of ['', null, 'other/logo.png', 'owner/../other/logo.png', 'owner/logo.svg', 'https://example.com/owner/photo.jpg']) assert.equal(helpers.ownWorkspaceMediaPath('owner', p), '');
});

test('office branding only accepts the existing supported image formats', () => {
  assert.equal(helpers.workspaceOfficeLogo({mime:'image/png',logo:'aGVsbG8='}), 'data:image/png;base64,aGVsbG8=');
  assert.equal(helpers.workspaceOfficeLogo({mime:'image/jpeg',logo:'YWJj'}), 'data:image/jpeg;base64,YWJj');
  for (const v of [null, {}, {mime:'image/svg+xml',logo:'YWJj'}, {mime:'image/png',logo:'not a base64 image'}, {mime:'image/png',logo:'a'.repeat(699053)}]) assert.equal(helpers.workspaceOfficeLogo(v), '');
});
