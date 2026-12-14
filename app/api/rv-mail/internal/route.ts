import {signVoltOutbound} from '@/lib/rv-signvolt-outbound-182m';
import {createHash,timingSafeEqual} from 'node:crypto';
import {env} from '@/lib/rv-mail-server';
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
 return Response.json({error:'Legacy transport retired. Use managed RealVolt Mail.'},{status:410});
 }catch(e){return Response.json({error:(e as Error).message},{status:400});}
}
