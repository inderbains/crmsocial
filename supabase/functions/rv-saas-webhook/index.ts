import {createClient} from 'npm:@supabase/supabase-js@2';
import Stripe from 'npm:stripe@17.7.0';
Deno.serve(async(req)=>{
 if(req.method!=='POST')return new Response('POST required',{status:405});
 const key=Deno.env.get('RV_SAAS_STRIPE_TEST_KEY')||'',secret=Deno.env.get('RV_SAAS_TEST_WEBHOOK_SECRET')||'';
 if(!key.startsWith('sk_test_')||!secret.startsWith('whsec_'))return new Response('Test billing not configured',{status:503});
 const stripe=new Stripe(key,{httpClient:Stripe.createFetchHttpClient()});
 let event:Stripe.Event;
 try{event=await stripe.webhooks.constructEventAsync(await req.text(),req.headers.get('stripe-signature')||'',secret,undefined,Stripe.createSubtleCryptoProvider());}catch{return new Response('Invalid signature',{status:400});}
 if(event.livemode||event.account)return new Response('Ignored');
 try{
 const obj=event.data.object as unknown as {id:string;metadata?:Record<string,string>};
 // Only pilot checkout/subscription events. Invoice events and entitlement changes are intentionally deferred.
 if(!['checkout.session.completed','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(event.type)||obj.metadata?.rv_saas_pilot!=='175b')return new Response('Ignored');
 const sb=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
 const r=await sb.rpc('rv175b_record_test_event',{p_event:event.id,p_type:event.type,p_object:obj.id});
 if(r.error)throw r.error;return new Response('OK');
 }catch{return new Response('Retry',{status:500});}
});
