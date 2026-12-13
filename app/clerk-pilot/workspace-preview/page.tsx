import { SignOutButton } from '@clerk/nextjs';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { notFound } from 'next/navigation';
import { clerkPilotOrigin } from '../../../lib/rv-clerk-pilot-181';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
const ORIGIN = 'https://realvolt.ca';
const DB = 'https://ilrylxpsbjxeluiuleyk.supabase.co';
const ISSUER = 'https://positive-pheasant-9496.clerk.accounts.dev';
const SUBJECT = 'user_3NPFeARbd2e7k7V6LTxSJ2pxAiM';
type Result =
  | { status: 'ok'; contact: number; listing: number; price: number | null }
  | { status: 'signin' }
  | { status: 'blocked' }
  | { status: 'unavailable' };
async function load(): Promise<Result> {
  try {
    const { userId, sessionId, sessionClaims } = await auth();
    if (!userId || !sessionId) return { status: 'signin' };
    if (userId !== SUBJECT || sessionClaims?.iss !== ISSUER || sessionClaims?.sub !== SUBJECT || sessionClaims?.sid !== sessionId || sessionClaims?.act) return { status: 'blocked' };
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key || process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, '') !== DB) return { status: 'unavailable' };
    // Fixed no-argument RPC only. Never accept a user ID or a table name from the browser.
    // This limited server RPC uses explicit ownership checks, not the existing user RLS policies.
    const db = createClient(DB, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (url, init) => fetch(url, { ...init, cache: 'no-store' }) } });
    const { data, error } = await db.rpc('rv_181c1_dummy_workspace');
    if (error) return { status: 'unavailable' };
    if (data === null) return { status: 'blocked' };
    if (typeof data !== 'object' || !Number.isSafeInteger(data.contact_count) || !Number.isSafeInteger(data.listing_count) || data.contact_count < 0 || data.listing_count < 0 || (data.price !== null && (typeof data.price !== 'number' || !Number.isFinite(data.price)))) return { status: 'unavailable' };
    return { status: 'ok', contact: data.contact_count, listing: data.listing_count, price: data.price };
  } catch { return { status: 'unavailable' }; }
}
const panel = { border: '1px solid #dce4d8', borderRadius: 14, padding: 20, background: 'white', width: '100%', boxSizing: 'border-box' as const };
export default async function WorkspacePreview() {
  if (clerkPilotOrigin() !== ORIGIN || process.env.RV_CLERK_LINK_PROBE_ENABLED !== 'true' || process.env.RV_CLERK_WORKSPACE_PREVIEW_ENABLED !== 'true') notFound();
  const result = await load();
  return <div style={panel}>
    <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}><h2 style={{margin:0}}>RealVolt workspace preview</h2><span style={{fontSize:12,color:'#65766d'}}>181C.1 · READ ONLY</span></div>
    {result.status === 'signin' ? <p>Sign in through <a href="/clerk-pilot/">RealVolt authentication</a>, then return here.</p> : result.status === 'blocked' ? <p>BLOCKED — this identity is not approved for the dummy workspace.</p> : result.status === 'unavailable' ? <p>NOT PASSED — workspace preview unavailable. Check deployment and SQL installation.</p> : <>
      <p>Clerk-only identity verified. No original RealVolt session was used.</p>
      <div style={{display:'grid',gap:12}}>
        <div style={{...panel,background:'#f6f7f2'}}><strong>CRM · My test contact</strong><p>{result.contact === 1 ? 'Test Client 181' : result.contact === 0 ? 'MISSING — create the dummy contact first.' : 'DUPLICATE — expected exactly one dummy contact.'}</p></div>
        <div style={{...panel,background:'#f6f7f2'}}><strong>Transactions · My draft listing</strong><p>{result.listing === 1 ? '123 Test Street, Surrey · Draft' : result.listing === 0 ? 'MISSING — create the dummy listing first.' : 'DUPLICATE — expected exactly one dummy listing.'}</p>{result.listing === 1 && result.price !== null && <p>{new Intl.NumberFormat('en-CA',{style:'currency',currency:'CAD'}).format(result.price)}</p>}</div>
      </div>
      <p><strong>{result.contact === 1 && result.listing === 1 ? 'PASS — Clerk-only restricted preview.' : 'NOT PASSED — check dummy records.'}</strong></p>
    </>}
    <p style={{fontSize:13,color:'#65766d'}}>Only the two approved dummy records are queried. No general workspace, write, brokerage or accounting access. This is not a test of the existing RLS policies using Clerk tokens.</p>
    <a href="/clerk-pilot/">Return to Clerk pilot</a>{result.status !== 'signin' && <div style={{marginTop:12}}><SignOutButton redirectUrl="/clerk-pilot/"><button type="button" style={{background:'#193e32',color:'white',padding:'10px 16px',border:0,borderRadius:8}}>Sign out</button></SignOutButton></div>}
  </div>;
}
