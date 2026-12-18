import type {SupabaseClient} from '@supabase/supabase-js';
// The durable database queue is authoritative. Dispatch eagerly after activation;
// the authenticated worker or profile button can process an unclaimed queued job.
export async function dispatchWelcome(db:SupabaseClient,offerId:string){
 try{const session=(await db.auth.getSession()).data.session;if(!session)return;
 void fetch('/api/rv-mail/onboarding/',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({offerId}),keepalive:true}).catch(()=>{});
 }catch{/* Email is not part of account activation. */}
}
