import {legacyMailRetired} from '@/lib/rv-mail-archive-182n';
import {signVoltOutbound} from '@/lib/rv-signvolt-outbound-182m';
import {createHash,timingSafeEqual} from 'node:crypto';
import {db,env,emailOK,sendMail} from '@/lib/rv-mail-server';
import {managedSystem} from '@/lib/rv-system-mail-182g';
import {managedSignVolt} from '@/lib/rv-signvolt-resend-182e';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
export async function POST(req:Request){
 try{
 const secret=env('RV_MAIL_BRIDGE_SECRET');if(secret.length<32||!timingSafeEqual(Buffer.from(digest(req.headers.get('x-rv-mail-secret')||'')),Buffer.from(digest(secret))))return Response.json({error:'Unauthorized'},{status:401});
 const raw=await req.text();if(raw.length>15_000_000)return Response.json({error:'Message exceeds size limit'},{status:413});const b=JSON.parse(raw);const owner=String(b.owner||'');if(!/^[0-9a-f-]{36}$/i.test(owner))throw new Error('Invalid mailbox owner');
 if(b.action==='managed-agent-invite'||b.action==='managed-platform-code')return await managedSystem(b,owner);
 if(b.action==='managed-signvolt-v2-lookup'||b.action==='managed-signvolt-v2-send')return await signVoltOutbound(b,owner);
 if(b.action==='managed-signvolt-lookup'||b.action==='managed-signvolt-send')return await managedSignVolt(b,owner);
 if(legacyMailRetired())return Response.json({error:'Legacy transport retired'},{status:410});
 const store=db();const c=await store.from('rv_mail_connections').select('email,provider').eq('user_id',owner).single();if(c.error||!c.data)throw new Error('Connect the sending mailbox in RealVolt Mail');
 if(!b.expectedSender||String(b.expectedSender).toLowerCase()!==c.data.email.toLowerCase())throw new Error('Connected mailbox does not match the required sender');
 if(b.action==='lookup')return Response.json({email:c.data.email,provider:c.data.provider});
 if(b.action!=='send')throw new Error('Unknown action');const to=String(b.to||''),subject=String(b.subject||''),body=String(b.body||''),key=String(b.key||'');if(!/^(signvolt-invite|signvolt-complete|closing)\//.test(key)||!emailOK(to)||!subject||subject.length>250||/[\r\n]/.test(subject)||!body||body.length>20000||!key||key.length>300)throw new Error('Invalid email request');
 const attachments:{filename:string;content:string}[]=Array.isArray(b.attachments)?b.attachments:[];if(attachments.length>20||attachments.some(a=>typeof a.filename!=='string'||a.filename.length>200||typeof a.content!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.content)||Buffer.from(a.content,'base64').subarray(0,5).toString()!=='%PDF-'))throw new Error('Only valid PDF attachments are supported');
 const size=attachments.reduce((n,a)=>n+Buffer.from(a.content,'base64').length,0);if(size>(c.data.provider==='microsoft'?2:10)*1024*1024)throw new Error('Attachments exceed mailbox pilot limit');
 const payload_hash=digest(JSON.stringify({owner,to,subject,body,attachments,sender:c.data.email}));const inserted=await store.from('rv_mail_bridge_attempts').insert({request_key:key,user_id:owner,payload_hash});if(inserted.error){if(inserted.error.code!=='23505')throw new Error('Install migration 137');const old=await store.from('rv_mail_bridge_attempts').select('*').eq('request_key',key).single();if(old.error||old.data.user_id!==owner||old.data.payload_hash!==payload_hash)throw new Error('Request mismatch');if(old.data.status==='accepted')return Response.json({status:'accepted',id:old.data.outbox_id});throw new Error('Prior attempt needs reconciliation; check Sent mail before retrying');}
 try{const result=await sendMail(owner,to,subject,body,null,attachments,true,c.data.email);const saved=await store.from('rv_mail_bridge_attempts').update({status:result.status,outbox_id:result.id}).eq('request_key',key);if(saved.error)throw new Error('Mail audit update failed; check Sent mail');if(result.status!=='accepted')throw new Error('Provider did not confirm acceptance; check Sent mail');return Response.json(result);}catch{throw new Error('Sending not confirmed; check mailbox and mail history before retrying');}
 }catch(e){return Response.json({error:(e as Error).message},{status:400});}
}
