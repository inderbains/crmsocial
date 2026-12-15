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
const MARKER = 'rv-clerk-workspace-pending-v2';
const CALLBACK = '/login/callback/';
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

export default function ClerkSsoTest({ entryPath = '/clerk-sso/' }: { entryPath?: '/clerk-sso/' | '/login/' | '/login/?method=clerk' | '/login/callback/' }) {
  const marker = MARKER;
  const autoStart = entryPath === '/login/' || entryPath === '/login/?method=clerk';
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
        const hash = new URLSearchParams(window.location.hash.slice(1));
        initiated = sessionStorage.getItem(marker) === '1';
        if (q.has('error') || q.has('error_description') || hash.has('error') || hash.has('error_description')) {
          const raw = q.get('error_code') || hash.get('error_code') || q.get('error') || hash.get('error') || '';
          const code = /^[a-z0-9_]{1,80}$/i.test(raw) ? raw : 'oauth_callback_error';
          throw new Error('Clerk sign-in was not completed by Supabase (' + code + ').');
        }
        if (entryPath === CALLBACK && (!initiated || !q.get('code'))) {
          throw new Error('No matching sign-in request or authorization code was received. Start again from the login page.');
        }
        // A new explicit visit to the login page can restart an abandoned request.
        // Never treat an abandoned marker as proof that a callback completed.
        if (autoStart && initiated && !q.has('code') && !window.location.hash) {
          sessionStorage.removeItem(marker);
          initiated = false;
        }
        if (!initiated) {
          if (q.has('code') || q.has('error') || q.has('error_description') || window.location.hash) {
            window.history.replaceState(null, '', entryPath);
            throw new Error('Unexpected authentication callback. Start again in a fresh Incognito window.');
          }
          if (localStorage.getItem(STORAGE) !== null) throw new Error('An existing workspace session is present. Use a fresh Incognito window.');
          setReady(true);
          setMessage(autoStart ? 'Redirecting to secure sign-in…' : 'Sign in with the approved account.');
          return;
        }
        if (!q.get('code')) throw new Error('No authorization code returned. Start again from the login page.');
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
        sessionStorage.removeItem(marker);
        window.history.replaceState(null, '', entryPath);
        setComplete(true);
        setMessage('Opening your existing RealVolt workspace…');
        // A verified matching Supabase session already exists. No extra pilot dashboard.
        window.location.replace('/workspace/');
      } catch (e) {
        if (initiated) {
          try { await db?.auth.signOut({scope:'local'}); } catch { /* Do not expose credentials. */ }
        }
        try { sessionStorage.removeItem(marker); } catch { /* Storage unavailable. */ }
        window.history.replaceState(null, '', entryPath);
        setMessage(e instanceof Error ? e.message : 'Sign-in failed.');
      } finally { setBusy(false); }
    }
    void check();
  }, [entryPath, marker, autoStart]);

  async function start() {
    if (!ready || running.current) return;
    running.current = true;
    setBusy(true);
    try {
      if (localStorage.getItem(STORAGE) !== null) throw new Error('An existing workspace session is present. Use a fresh Incognito window.');
      const db = getPilotClient();
      const existing = await db.auth.getSession();
      if (existing.error || existing.data.session) throw new Error('Could not confirm a clean browser session.');
      sessionStorage.setItem(marker, '1');
      const {data,error} = await db.auth.signInWithOAuth({
        provider: PROVIDER as Parameters<SupabaseClient['auth']['signInWithOAuth']>[0]['provider'],
        options: {redirectTo: `${ORIGIN}${CALLBACK}`, scopes:'openid profile email', skipBrowserRedirect:true},
      });
      if (error || !data.url) throw new Error('Could not start the configured Clerk OAuth provider.');
      const redirect = new URL(data.url);
      if (redirect.origin !== DB || redirect.pathname !== '/auth/v1/authorize') throw new Error('Unexpected authorization URL.');
      window.location.assign(redirect.href);
    } catch (e) {
      try { sessionStorage.removeItem(marker); } catch { /* Storage unavailable. */ }
      setReady(false);
      setMessage(e instanceof Error ? e.message : 'Could not start sign-in.');
      setBusy(false);
      running.current = false;
    }
  }

  // Visiting the canonical login is the sign-in request.
  // Start the existing OAuth flow immediately, without a second login form.
  useEffect(() => {
    if (autoStart && ready && !complete && !running.current) void start();
    // Run once when the initial browser/session check completes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, ready, complete]);

  // Only a quiet, consistent transition is visible during the secure exchange.
  if (busy || complete || (autoStart && ready)) return <p role="status" aria-live="polite" style={{margin:0,color:'#193e32'}}>Opening your workspace…</p>;
  return <main style={{width:'100%',maxWidth:440, padding:24, boxSizing:'border-box', color:'#193e32'}}>
    <h1>RealVolt sign-in</h1>
    <p role="status">{message}</p>
    {!autoStart && ready && !complete && <button disabled={busy} onClick={start}>Sign in</button>}
    {!busy && !complete && <p><a href="/login/">Try sign-in again</a></p>}
    {!busy && !complete && <p><a href="/login/?method=email">Account recovery / existing email login</a></p>}
  </main>;
}
