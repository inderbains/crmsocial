import {createClient} from 'npm:@supabase/supabase-js@2.89.0';
import {mailBridge} from '../_shared/rv-mail-bridge.ts';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(ok:boolean,status=200)=>new Response(JSON.stringify({ok}),{status,headers:{...cors,'Content-Type':'application/json'}});
function code(){const a=new Uint32Array(1);do{crypto.getRandomValues(a);}while(a[0]>=4294000000);return String(a[0]%1000000).padStart(6,'0');}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});if(req.method!=='POST')return reply(false,405);
 try{
  const token=req.headers.get('Authorization')?.replace(/^Bearer /i,'');if(!token)return reply(false,401);
  const url=Deno.env.get('SUPABASE_URL')!,key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!;
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const auth=createClient(url,anon,{global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false}});
  const u=await db.auth.getUser(token);if(u.error||!u.data.user)return reply(false,403);
  const allowed=await auth.rpc('rv_platform_email_context');if(allowed.error||allowed.data!==true)return reply(false,403);
  // Token is checked by Auth and the user-scoped RPC before reading its session claim.
  const encoded=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');
  const claims=JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length/4)*4,'=')));
  const session=claims.session_id;if(claims.sub!==u.data.user.id||typeof session!=='string'||!u.data.user.email)return reply(false,403);
  const otp=code();const issued=await db.rpc('rv_platform_email_issue',{p_user:u.data.user.id,p_session:session,p_code:otp});
  if(issued.error||issued.data!==true)return reply(false,429);
  const text=`Your RealVolt platform administrator verification code is ${otp}. It expires in 10 minutes. Do not share this code. If you did not request it, change your password and review your account security.`;
  await mailBridge({action:'managed-platform-code',owner:u.data.user.id,to:u.data.user.email,body:text,requestId:crypto.randomUUID()});
  return reply(true);
 }catch{return reply(false,502);}
});
