'use client';

import { useEffect, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// 184H: isolated OAuth compatibility test. No service-role token or custom session minting.
const ORIGIN = 'https://realvolt.ca';
const DB = 'https://ilrylxpsbjxeluiuleyk.supabase.co';
const PROVIDER = 'custom:clerk-realvolt';
const UID = 'efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const SUBJECT = 'user_3NTpWvtWrlJOshHY0DpPqsSGal7';
const EMAIL = 'real2volt@gmail.com';
const MARKER = 'rv-184h-clerk-sso-pending';
const STORAGE = 'sb-ilrylxpsbjxeluiuleyk-auth-token';
let client: SupabaseClient | null = null;

function getPilotClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '');
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (window.location.origin !== ORIGIN || url !== DB || !key) throw new Error('Test configuration is unavailable.');
  // Same storage key as the original workspace, but use PKCE for this OAuth exchange.
  return client ??= createClient(url, key, { auth: {
    storageKey: STORAGE, flowType: 'pkce', persistSession: true,
    detectSessionInUrl: true, autoRefreshToken: true,
  }});
}

export default function ClerkSsoTest() {
  const checked = useRef(false);
  const running = useRef(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('Checking sign-in…');
  const [ready, setReady] = useState(false);
  const [complete, setComplete] = useState(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    async function check() {
      let db: SupabaseClient | null = null;
      let initiated = false;
      try {
        if (window.location.origin !== ORIGIN) throw new Error('Use the canonical RealVolt website.');
        const q = new URLSearchParams(window.location.search);
        initiated = sessionStorage.getItem(MARKER) === '1';
        if (!initiated) {
          if (q.has('code') || q.has('error') || q.has('error_description') || window.location.hash) {
            window.history.replaceState(null, '', '/clerk-sso/');
            throw new Error('Unexpected authentication callback. Start again in a fresh Incognito window.');
          }
          if (localStorage.getItem(STORAGE) !== null) throw new Error('An existing workspace session is present. Use a fresh Incognito window.');
          setReady(true);
          setMessage('Sign in with the approved Clerk test account.');
          return;
        }
        if (q.has('error') || q.has('error_description')) throw new Error('OAuth sign-in was rejected or cancelled. Check the provider configuration.');
        db = getPilotClient();
        // Supabase's initialization handles the PKCE code exchange before getSession resolves.
        const sessionResult = await db.auth.getSession();
        if (sessionResult.error || !sessionResult.data.session) throw new Error('Supabase did not establish a session. Check the OAuth provider and callback settings.');
        const {data,error} = await db.auth.getUser();
        const user = data.user;
        const identity = user?.identities?.find(i => i.provider === PROVIDER &&
          (i.identity_data?.sub === SUBJECT || i.id === SUBJECT));
        if (error || !user || user.id !== UID || user.email?.toLowerCase() !== EMAIL || !user.email_confirmed_at || !identity) {
          throw new Error('The existing approved account or Clerk identity did not match. The workspace will not open.');
        }
        sessionStorage.removeItem(MARKER);
        window.history.replaceState(null, '', '/clerk-sso/');
        setComplete(true);
        setMessage('Opening your existing RealVolt workspace…');
        // A verified matching Supabase session already exists. No extra pilot dashboard.
        window.location.replace('/workspace/');
      } catch (e) {
        if (initiated) {
          try { await db?.auth.signOut({scope:'local'}); } catch { /* Do not expose credentials. */ }
          try { sessionStorage.removeItem(MARKER); } catch { /* Storage unavailable. */ }
          window.history.replaceState(null, '', '/clerk-sso/');
        }
        setMessage(e instanceof Error ? e.message : 'Sign-in failed.');
      } finally { setBusy(false); }
    }
    void check();
  }, []);

  async function start() {
    if (!ready || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      if (localStorage.getItem(STORAGE) !== null) throw new Error('An existing workspace session is present. Use a fresh Incognito window.');
      const db = getPilotClient();
      const existing = await db.auth.getSession();
      if (existing.error || existing.data.session) throw new Error('Could not confirm a clean browser session.');
      sessionStorage.setItem(MARKER, '1');
      const {data,error} = await db.auth.signInWithOAuth({
        provider: PROVIDER as Parameters<SupabaseClient['auth']['signInWithOAuth']>[0]['provider'],
        options: {redirectTo: `${ORIGIN}/clerk-sso/`, scopes:'openid profile email', skipBrowserRedirect:true},
      });
      if (error || !data.url) throw new Error('Could not start the configured Clerk OAuth provider.');
      const redirect = new URL(data.url);
      if (redirect.origin !== DB || redirect.pathname !== '/auth/v1/authorize') throw new Error('Unexpected authorization URL.');
      window.location.assign(redirect.href);
    } catch (e) {
      try { sessionStorage.removeItem(MARKER); } catch { /* Storage unavailable. */ }
      setMessage(e instanceof Error ? e.message : 'Could not start sign-in.');
      setBusy(false);
      running.current = false;
    }
  }

  return <main style={{maxWidth:640, margin:'64px auto', padding:24, color:'#193e32'}}>
    <h1>RealVolt sign-in</h1>
    <p>184H • approved dummy-account compatibility test</p>
    <p role="status">{message}</p>
    {ready && !complete && <button disabled={busy} onClick={start}>Continue with Clerk</button>}
    {complete && <a href="/workspace/">Open original RealVolt workspace</a>}
    <p><a href="/?rv_legacy_login=1">Existing login</a></p>
  </main>;
}
