import {createHash,timingSafeEqual} from 'node:crypto';
import {db,env,sendMail} from '@/lib/rv-mail-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const hash=(s:string)=>createHash('sha256').update(s).digest();
export async function POST(req:Request){
 try{const secret=env('RV_MAIL_WORKER_SECRET');const token=req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]||'';if(secret.length<32||!timingSafeEqual(hash(secret),hash(token)))return Response.json({error:'Unauthorized'},{status:401});
 const s=db();const stale=await s.from('rv_mail_schedule').update({status:'unknown',finished_at:new Date().toISOString()}).eq('status','processing').lt('claimed_at',new Date(Date.now()-30*60000).toISOString());if(stale.error)throw new Error('Schedule recovery unavailable');const r=await s.from('rv_mail_schedule').select('*').eq('status','queued').lte('due_at',new Date().toISOString()).order('due_at').limit(3);if(r.error)throw new Error('Schedule unavailable');let processed=0;
 for(const job of r.data){const claim=await s.from('rv_mail_schedule').update({status:'processing',claimed_at:new Date().toISOString()}).eq('id',job.id).eq('status','queued').select('id').maybeSingle();if(claim.error||!claim.data)continue;let status='unknown';try{if(job.contact_id){const c=await s.from('crm_contacts').select('email,communication_consent').eq('id',job.contact_id).eq('user_id',job.user_id).single();if(c.error||c.data?.email?.trim()!==job.recipient||c.data?.communication_consent!=='Opted in')throw new Error('Contact changed');}const result=await sendMail(job.user_id,job.recipient,job.subject,job.body,job.contact_id,[],false,job.sender);status=result.status;}catch{status='unknown';}await s.from('rv_mail_schedule').update({status,finished_at:new Date().toISOString()}).eq('id',job.id).eq('status','processing');processed++;}return Response.json({processed});
 }catch{return Response.json({error:'Worker unavailable'},{status:500});}
}
