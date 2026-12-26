import {actor,db} from '@/lib/rv-mail-server';
import {verifiedDomain} from '@/lib/rv-custom-domain-182k';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
async function context(req:Request){
 const u=await actor(req),s=db();
 const m=await s.from('brokerage_members').select('brokerage_id').eq('user_id',u.id).eq('role','admin').maybeSingle();
 if(m.error||!m.data||!uuid.test(String(m.data.brokerage_id)))throw new Error('Brokerage access denied');
 const id=String(m.data.brokerage_id),check=await s.rpc('rv147_admin',{p_user:u.id,p_brokerage:id});
 if(check.error||check.data!==true)throw new Error('Brokerage access denied');
 return {u,s,id};
}
export async function GET(req:Request){
 try{const {u,s,id}=await context(req);const r=await s.rpc('rv235_admin_agent_mailboxes',{p_admin:u.id,p_brokerage:id});
 if(r.error||!r.data)return reply({error:'Agent address settings unavailable'},503);
 return reply(r.data);
 }catch{return reply({error:'Brokerage administrator access required'},403);}
}
export async function POST(req:Request){
 try{
  const {u,s,id}=await context(req),raw=await req.text();if(raw.length>4096)return reply({error:'Request too large'},413);
  const body=JSON.parse(raw),member=String(body.userId||'');
  if(!uuid.test(member)||!['assign','revoke'].includes(body.action))return reply({error:'Choose a valid agent and action'},400);
  if(body.action==='revoke'){
   const r=await s.rpc('rv235_revoke_agent_mailbox',{p_admin:u.id,p_brokerage:id,p_user:member});
   if(r.error||r.data!==true)return reply({error:'Agent address could not be retired'},400);
   return reply({ok:true});
  }
  const target=await s.from('brokerage_members').select('role').eq('brokerage_id',id).eq('user_id',member).maybeSingle();
  if(target.error||target.data?.role!=='agent')return reply({error:'Select an agent, not a brokerage administrator.'},400);
  const local=String(body.local||'').trim().toLowerCase();
  if(!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(local)||local.length>64)return reply({error:'Choose a valid individual mailbox name'},400);
  const limit=await s.rpc('rv_mail_connection_attempt',{p_user:u.id});if(limit.error)return reply({error:'Request limit reached; try again later'},429);
  const domain=await s.from('rv182f_domains').select('brokerage_id,domain,provider_id,ownership_token,state').eq('brokerage_id',id).eq('state','verified').maybeSingle();
  if(domain.error||!domain.data?.provider_id)return reply({error:'Verify the brokerage domain first'},409);
  await verifiedDomain(domain.data as Parameters<typeof verifiedDomain>[0]);
  const r=await s.rpc('rv235_assign_agent_mailbox',{p_admin:u.id,p_brokerage:id,p_user:member,p_local:local});
  if(r.error||r.data!==true)return reply({error:'The address is reserved, already assigned, or the agent is not eligible. Retire an existing address before assigning another.'},409);
  return reply({ok:true});
 }catch{return reply({error:'Address operation unavailable. Confirm domain verification and brokerage administrator access.'},400);}
}

