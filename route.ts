import {createClient} from '@supabase/supabase-js';
import {NextResponse} from 'next/server';
import {bridgeConfig,BridgeError,DB,EMAIL,ORIGIN,UID,verifyPilotToken,exchangePilot} from '../../../lib/rv-clerk-original-185';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(status:number,body:object)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff'}});
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url:RequestInfo|URL,init?:RequestInit)=>fetch(url,{...init,cache:'no-store',signal:AbortSignal.timeout(12000)})}};
export async function POST(request:Request){
 const cfg=bridgeConfig(process.env);
 if(!cfg)return reply(404,{code:'ORIGINAL_WORKSPACE_TEST_DISABLED'});
 if(request.headers.get('host')?.toLowerCase()!==new URL(ORIGIN).host||request.headers.get('origin')!==ORIGIN||request.headers.get('sec-fetch-site')!=='same-origin'||request.headers.get('x-rv-bridge')!=='185-test')return reply(403,{code:'ORIGIN_REJECTED'});
 try{
  const proof=await verifyPilotToken(request.headers.get('authorization'));
  const admin=createClient(DB,cfg.service,opts),ordinary=createClient(DB,cfg.key,opts);
  const eligible=async()=>{const r=await admin.rpc('rv_185_original_test_eligible');if(r.error)throw new BridgeError('ELIGIBILITY_CHECK_UNAVAILABLE',503);return r.data===true;};
  const result=await exchangePilot(proof,{
   resolve:async bearer=>{
    // Supabase independently authenticates the actual production token and uses its existing audited resolver.
    const r=await fetch(`${DB}/rest/v1/rpc/rv_policy_user_uuid`,{method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{apikey:cfg.key,Authorization:bearer,'Content-Type':'application/json',Accept:'application/json'},body:'{}'});
    if(!r.ok)throw new BridgeError(`SUPABASE_TOKEN_HTTP_${r.status}`,r.status===401||r.status===403?403:503);
    return await r.json();
   },
   eligible,
   accountEligible:async()=>{
    const [account,factors]=await Promise.all([admin.auth.admin.getUserById(UID),admin.auth.admin.mfa.listFactors({userId:UID})]);
    if(account.error||factors.error)throw new BridgeError('ACCOUNT_CHECK_UNAVAILABLE',503);
    const u=account.data.user;
    return !!u&&u.id===UID&&u.email?.toLowerCase()===EMAIL&&!!u.email_confirmed_at&&Array.isArray(factors.data?.factors)&&factors.data.factors.length===0;
   },
   claim:async sid=>{const r=await admin.rpc('rv_185_claim_original_test_session',{p_sid:sid});if(r.error)throw new BridgeError('SESSION_CLAIM_UNAVAILABLE',503);return r.data===true;},
   issue:async()=>{
    // Original bridge mechanism. Fixed account, never an email or UID supplied by the request.
    const generated=await admin.auth.admin.generateLink({type:'magiclink',email:EMAIL});
    if(generated.error||generated.data.user?.id!==UID||!generated.data.properties?.hashed_token)throw new BridgeError('SUPABASE_LINK_UNAVAILABLE',503);
    const verified=await ordinary.auth.verifyOtp({type:'magiclink',token_hash:generated.data.properties.hashed_token});
    if(verified.error||!verified.data.session||verified.data.user?.id!==UID||verified.data.session.user.id!==UID)throw new BridgeError('SUPABASE_SESSION_UNAVAILABLE',503);
    return {access_token:verified.data.session.access_token,refresh_token:verified.data.session.refresh_token,uid:verified.data.session.user.id};
   },
   revoke:async()=>{await ordinary.auth.signOut({scope:'local'});},
  });
  return reply(200,{code:'ORIGINAL_WORKSPACE_READY',access_token:result.access_token,refresh_token:result.refresh_token});
 }catch(e){return e instanceof BridgeError?reply(e.status,{code:e.code}):reply(503,{code:'ORIGINAL_WORKSPACE_EXCHANGE_FAILED'});}
}
