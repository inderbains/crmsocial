import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { clerkPilotOrigin } from '../../../../lib/rv-clerk-pilot-181';
export const dynamic = 'force-dynamic';
const ORIGIN='https://realvolt.ca';
const DB='https://ilrylxpsbjxeluiuleyk.supabase.co';
const ISSUER='https://positive-pheasant-9496.clerk.accounts.dev';
const SUBJECT='user_3NPFeARbd2e7k7V6LTxSJ2pxAiM';
const OWNER='efedc0c6-e6f3-4ff2-aadc-eb16b194edd4';
const authOptions={persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
const reply=(message:string,status=200,checks?:{label:string;result:string}[])=>Response.json({message,checks},{status,headers:{'Cache-Control':'no-store, private'}});
export async function POST(request:Request) {
  if (clerkPilotOrigin()!==ORIGIN || process.env.RV_CLERK_LINK_PROBE_ENABLED!=='true') return reply('Not found',404);
  if (request.headers.get('origin')!==ORIGIN || !request.headers.get('content-type')?.startsWith('application/json')) return reply('BLOCKED — invalid request origin or type.',403);
  try {
    const {userId,sessionId,sessionClaims}=await auth();
    if (!userId || !sessionId) return reply('Sign in through the Clerk pilot first.',401);
    if (userId!==SUBJECT || sessionClaims?.iss!==ISSUER || sessionClaims?.sub!==SUBJECT || sessionClaims?.sid!==sessionId || sessionClaims?.act) return reply('BLOCKED — not the approved Clerk test account.',403);
    const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
    const pub=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!key || !pub || process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,'')!==DB) return reply('Diagnostic database configuration unavailable.',503);
    // Service role ONLY for existing fixed mapping probe; never for workspace data.
    const admin=createClient(DB,key,{auth:authOptions});
    const probe=await admin.rpc('rv_181b6_test_link_probe');
    if (probe.error) return reply('Mapping diagnostic unavailable.',503);
    if (probe.data!==true) return reply('BLOCKED — mapping missing, revoked or privileged.',403);
    const raw=await request.text();
    if (raw.length>20000) return reply('Invalid request.',400);
    const {legacyToken}=JSON.parse(raw);
    if (typeof legacyToken!=='string' || legacyToken.length>16000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(legacyToken)) return reply('Original RealVolt session required.',401);
    // Verify token with Supabase Auth, then use ONLY the original user JWT for RLS queries.
    const db=createClient(DB,pub,{auth:authOptions,global:{headers:{Authorization:`Bearer ${legacyToken}`}}});
    const {data,error}=await db.auth.getUser(legacyToken);
    if (error || !data.user) return reply('Original RealVolt session expired or invalid. Sign in again.',401);
    if (data.user.id!==OWNER || data.user.email?.toLowerCase()!=='real2volt@gmail.com' || !data.user.email_confirmed_at) return reply('BLOCKED — original RealVolt account does not match approved Clerk identity.',403);
    const [crm,deal,otherCrm,otherDeals]=await Promise.all([
      db.from('crm_contacts').select('id',{count:'exact',head:true}).eq('user_id',OWNER).eq('full_name','Test Client 181').eq('email','test@example.com'),
      db.from('deal_files').select('id',{count:'exact',head:true}).eq('user_id',OWNER).eq('address','123 Test Street, Surrey').eq('review_status','Draft').is('rv_deleted_at',null),
      db.from('crm_contacts').select('id',{count:'exact',head:true}).neq('user_id',OWNER),
      db.from('deal_files').select('id',{count:'exact',head:true}).neq('user_id',OWNER),
    ]);
    if ([crm,deal,otherCrm,otherDeals].some(x=>x.error || x.count===null)) return reply('NOT PASSED — a read query failed. No record details returned.',503);
    const checks=[
      {label:'Clerk and Supabase identity match',result:'PASS'},
      {label:'Own dummy CRM contact',result:crm.count===1?'PASS':crm.count===0?'MISSING':'DUPLICATE'},
      {label:'Own dummy draft listing',result:deal.count===1?'PASS':deal.count===0?'MISSING':'DUPLICATE'},
      {label:'Other users’ CRM records hidden',result:otherCrm.count===0?'PASS':'FAIL'},
      {label:'Other users’ transactions hidden',result:otherDeals.count===0?'PASS':'FAIL'},
    ];
    return reply(checks.every(c=>c.result==='PASS')?'PASS — dual-session workspace read checks.':'NOT PASSED — review the checks below.',200,checks);
  } catch { return reply('Diagnostic unavailable. No credentials or record details returned.',503); }
}
