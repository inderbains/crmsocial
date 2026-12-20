import {createHash,timingSafeEqual} from 'node:crypto';
import {actor,db,env,emailOK} from '@/lib/rv-mail-server';
import {brokerageSender,brokerageRecipient,sendBrokerage} from '@/lib/rv-brokerage-resend-182g';
import type {ResendAttachment} from '@/lib/rv-resend-server';
import {readReviewedClosingPacket,validClosingAttachment} from '@/supabase/functions/_shared/closing-packet-217.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const digest=(v:string)=>createHash('sha256').update(v).digest('hex');
const reply=(v:unknown,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'no-store'}});
type Attachment={filename:string;content:string};
export async function POST(req:Request){try{
 const secret=env('RV_MAIL_BRIDGE_SECRET');if(secret.length<32||!timingSafeEqual(Buffer.from(digest(secret)),Buffer.from(digest(req.headers.get('x-rv-mail-secret')||''))))return reply({error:'Unauthorized'},401);
 const u=await actor(req),s=db();const raw=await req.text();if(raw.length>4096)return reply({error:'Request too large'},413);const b=JSON.parse(raw);
 if(!['lookup','send'].includes(b.action)||! /^[0-9a-f-]{36}$/i.test(String(b.deal_id||'')))throw new Error('Invalid closing request');
 const d=await s.from('deal_files').select('id,user_id,brokerage_id,kind,rv_stage,review_status,rv_deleted_at').eq('id',b.deal_id).single();
 if(d.error||!d.data||d.data.rv_deleted_at||d.data.kind!=='Sale'||!['Sold','Completed'].includes(d.data.rv_stage)||d.data.review_status!=='Approved')throw new Error('Approved sale required');
 const id=d.data.brokerage_id;
 const [admin,owner,assignment]=await Promise.all([s.rpc('rv147_admin',{p_user:u.id,p_brokerage:id}),s.from('brokerage_members').select('user_id').eq('user_id',d.data.user_id).eq('brokerage_id',id).maybeSingle(),s.from('transaction_reviewers').select('admin_id').eq('agent_id',d.data.user_id).eq('admin_id',u.id).maybeSingle()]);
 if(admin.error||admin.data!==true||owner.error||!owner.data||assignment.error||!assignment.data)return reply({error:'Assigned brokerage admin required'},403);
 const mailbox=await brokerageSender(u.id,id);if(b.action==='lookup')return reply({email:mailbox.email,provider:'resend'});
 const key=String(b.key||'');if(!key.startsWith('closing/'+d.data.id+'/')||key.length>300)throw new Error('Invalid closing reference');
 const log=await s.from('closing_deliveries').select('*').eq('request_key',key).eq('deal_id',d.data.id).eq('brokerage_id',id).eq('created_by',u.id).single();
 if(log.error||!log.data)throw new Error('Manually reviewed closing request required');
 const p=await readReviewedClosingPacket(s,log.data,id,d.data.id);const to=log.data.recipient_email,subject=p?.subject,body=p?.text;const attachments:Attachment[]=p?.attachments;
 if(p?.from!==mailbox.email||p?.reply_to!==mailbox.email||!Array.isArray(p?.to)||p.to.length!==1||p.to[0]!==to||!emailOK(to)||typeof subject!=='string'||!subject||subject.length>250||/[\r\n]/.test(subject)||typeof body!=='string'||!body||body.length>20000||!Array.isArray(attachments)||attachments.length>24||attachments.some(a=>typeof a.filename!=='string'||a.filename.length>200||typeof a.content!=='string'||! /^[A-Za-z0-9+/]+={0,2}$/.test(a.content)||!validClosingAttachment(a.filename,Buffer.from(a.content,'base64'))))throw new Error('Closing message invalid or mailbox changed; preview again');
 const html=p?.html;let inlineLogo:ResendAttachment|undefined;
 if(html!==undefined&&(typeof html!=='string'||html.length>100000||!html))throw new Error('Invalid reviewed email branding; preview again');
 if(p?.inline_logo!=null){
  const a=p.inline_logo;
  if(!html||a.content_id!=='rv-closing-logo'||!['brokerage-logo.png','brokerage-logo.jpg'].includes(a.filename)||typeof a.content!=='string'||a.content.length>699052||! /^[A-Za-z0-9+/]+={0,2}$/.test(a.content))throw new Error('Invalid reviewed brokerage logo');
  const bytes=Buffer.from(a.content,'base64'),png=a.filename.endsWith('.png')&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg=a.filename.endsWith('.jpg')&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  if(!bytes.length||bytes.length>512*1024||(!png&&!jpg)||bytes.toString('base64')!==a.content)throw new Error('Invalid reviewed brokerage logo');
  inlineLogo={filename:a.filename,content:a.content,content_id:a.content_id};
 }
 if(attachments.length+(inlineLogo?1:0)>24||attachments.reduce((n,a)=>n+Buffer.from(a.content,'base64').length,0)+(inlineLogo?Buffer.from(inlineLogo.content,'base64').length:0)>10*1024*1024)throw new Error('PDF attachments and logo exceed mailbox limit');
 // Stable request UUID: the existing brokerage reservation enforces uniqueness and rate limits.
 const h=digest(key);const requestId=h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);
 const prior=await s.from('rv_brokerage_mail_log').select('id,status,created_at,provider_id').eq('brokerage_id',id).eq('request_id',requestId).maybeSingle();
 if(prior.error)throw new Error('Mail history unavailable');
 let existingMailId:string|undefined;
 if(prior.data){
  if(prior.data.status==='accepted')return reply({status:'accepted',id:prior.data.id});
  // Old implementation stopped before Resend if the atomic archive failed. Only recover
  // an aged pending record with no archived files and no provider id; never retry unknown.
  if(prior.data.status!=='pending'||prior.data.provider_id||Date.now()-Date.parse(prior.data.created_at)<120000)throw new Error('Previous attempt requires reconciliation; check Sent mail');
  const archived=await s.from('rv182n_sent_files').select('id',{count:'exact',head:true}).eq('brokerage_id',prior.data.id);
  if(archived.error||archived.count!==0)throw new Error('Previous attempt requires reconciliation; check Sent mail');
  existingMailId=prior.data.id;
 }
 const legacy=await s.from('rv_mail_bridge_attempts').select('request_key').eq('request_key',key).maybeSingle();if(legacy.error||legacy.data)throw new Error('Prior personal mailbox attempt requires reconciliation');
 if(log.data.status!=='pending')throw new Error('Closing request is not pending');
 await brokerageRecipient(u.id,to);
 return reply(await sendBrokerage(u.id,id,mailbox.email,to,subject,body,requestId,attachments,html?{html,inlineLogo}:undefined,{existingMailId}));
 }catch(e){return reply({error:e instanceof Error?e.message:'Closing email unavailable'},400);}}


