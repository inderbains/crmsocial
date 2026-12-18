import {createClient} from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17.7.0';
Deno.serve(async(req)=>{
 const origin=Deno.env.get('RV_SAAS_RETURN_ORIGIN')||'';
 const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
 const out=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
 if(req.method==='OPTIONS')return new Response(null,{headers:cors});
 if(req.method!=='POST')return out({error:'POST required'},405);
 try{
 const key=Deno.env.get('RV_SAAS_STRIPE_TEST_KEY')||'';
 if(!key.startsWith('sk_test_')||!origin.startsWith('https://')||new URL(origin).origin!==origin)return out({error:'Test billing not configured'},503);
 const auth=req.headers.get('Authorization');if(!auth?.startsWith('Bearer '))return out({error:'Sign in required'},401);
 const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
 const user=await sb.auth.getUser();if(user.error||!user.data.user)return out({error:'Invalid session'},401);
 const body=await req.json();if(typeof body.user_id!=='string'||!/^[0-9a-f-]{36}$/i.test(body.user_id))return out({error:'Invalid target'},400);
 const interval=body.interval??'month';if(!['month','year'].includes(interval))return out({error:'Invalid billing interval'},400);
 const q=await sb.rpc('rv190_test_quote',{p_user:body.user_id,p_interval:interval});if(q.error)return out({error:'Quote unavailable; verified platform owner required'},403);
 if(!q.data.checkout_allowed||q.data.kind!=='independent')return out({error:'Checkout unavailable for this account'},409);
 const cents=q.data.interval_cents,trial=q.data.trial_days;if(q.data.interval!==interval||!Number.isInteger(cents)||cents<50||cents>99999999||!Number.isInteger(trial)||trial<0||trial>90)return out({error:'Invalid test offer'},400);
 const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient()});
 const session=await stripe.checkout.sessions.create({mode:'subscription',line_items:[{price_data:{currency:'cad',unit_amount:cents,product_data:{name:'RealVolt independent agent (TEST)'},recurring:{interval}},quantity:1}],client_reference_id:body.user_id,metadata:{rv_saas_pilot:'175b'},payment_method_collection:'always',payment_method_types:['card'],subscription_data:{metadata:{rv_saas_pilot:'175b',rv_user_id:body.user_id},...(trial>0?{trial_period_days:trial}:{})},success_url:origin+'/admin?billing_test=success',cancel_url:origin+'/admin?billing_test=cancel'}, {idempotencyKey:`rv190-${body.user_id}-${interval}-${cents}-${trial}-${new Date().toISOString().slice(0,10)}`});
 if(session.livemode||!session.url)return out({error:'Unexpected Stripe response'},502);
 return out({url:session.url,test_mode:true});
 }catch{ return out({error:'Test checkout failed; check configuration in Stripe'},500); }
});
