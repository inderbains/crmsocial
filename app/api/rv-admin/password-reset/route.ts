import {createClient} from '@supabase/supabase-js';
import {boundedJSON} from '@/lib/rv-mail-files-182n';
import {ADMIN_RECOVERY_ORIGIN,ADMIN_RECOVERY_URL} from '@/lib/rv-admin-recovery-201';

export const runtime='nodejs';
export const dynamic='force-dynamic';
// Match the single verified platform owner in migration 084. Kept on the server.
const OWNER_EMAIL='inderbains@gmail.com';
const respond=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function POST(req:Request){
 if(req.headers.get('origin')!==ADMIN_RECOVERY_ORIGIN)return respond({error:'Request not permitted'},403);
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return respond({error:'Invalid request'},415);
 try{
  const body=await boundedJSON(req,1024);
  const email=typeof body?.email==='string'?body.email.trim().toLowerCase():'';
  if(email.length>254||!email.includes('@'))return respond({error:'Enter a valid email address'},400);
  // Do not send password reset messages for non-owner accounts from this page.
  if(email!==OWNER_EMAIL)return respond({ok:true});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if(!url||!key)return respond({error:'Password recovery is temporarily unavailable'},503);
  // Supabase owns token generation, expiry, email delivery and recovery rate limits.
  // This request uses only the publishable key, never a service role or an admin session.
  const sb=createClient(url,key,{auth:{flowType:'implicit',persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const r=await sb.auth.resetPasswordForEmail(email,{redirectTo:ADMIN_RECOVERY_URL});
  if(r.error)return respond({error:'Unable to send recovery email. Try again in a few minutes.'},r.error.status===429?429:503);
  return respond({ok:true});
 }catch{return respond({error:'Unable to request password recovery'},400);}
}
