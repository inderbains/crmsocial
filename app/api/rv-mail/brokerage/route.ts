import {actor,db,emailOK,seal,unseal,config,random,challenge,env,exchange,identity,type Provider} from '@/lib/rv-mail-server';
import {smtpTransport,type SmtpCredentials} from '@/lib/rv-mail-smtp';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const reply=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
async function context(req:Request){
 const u=await actor(req),s=db();
 const m=await s.from('brokerage_members').select('brokerage_id').eq('user_id',u.id).eq('role','admin');
 if(m.error||m.data?.length!==1)throw new Error('No single authorized brokerage');
 const id=String(m.data[0].brokerage_id);const check=async()=>{const r=await s.rpc('rv147_admin',{p_user:u.id,p_brokerage:id});if(r.error||r.data!==true)throw new Error('Brokerage access unavailable');};await check();return {u,s,id,check};
}
export async function GET(req:Request){try{const {s,id}=await context(req);const [c,h]=await Promise.all([s.from('rv_brokerage_mailboxes').select('email,provider,updated_at').eq('brokerage_id',id).maybeSingle(),s.from('rv_brokerage_mail_log').select('id,sender,recipient,subject,status,created_at').eq('brokerage_id',id).order('created_at',{ascending:false}).limit(30)]);if(c.error||h.error)return reply({error:'Shared mailbox storage unavailable'},503);return reply({connection:c.data,history:h.data});}catch{return reply({error:'Brokerage access unavailable'},403);}}
export async function POST(req:Request){try{
 const {u,s,id,check}=await context(req);const raw=await req.text();if(raw.length>20000)return reply({error:'Request too large'},413);const b=JSON.parse(raw);if(['oauth','connect','disconnect'].includes(b.action))return reply({error:'Legacy mailbox connection setup is retired. Use RealVolt Mail.'},410);
 const limit=await s.rpc('rv_mail_connection_attempt',{p_user:u.id});if(limit.error)return reply({error:'Request limit reached or unavailable'},429);
 if(b.action==='oauth'){
  const email=String(b.email||'').trim().toLowerCase();if(!emailOK(email)||b.authorized!==true||!['google','microsoft'].includes(b.provider))throw new Error('Invalid mailbox authorization');
  const existing=await s.from('rv_brokerage_mailboxes').select('email').eq('brokerage_id',id).maybeSingle();if(existing.error||existing.data)throw new Error('Disconnect existing mailbox first');
  const provider=b.provider as Provider,c=config(provider),state=random(),verifier=random();
  await check();const removed=await s.from('rv_brokerage_oauth_states').delete().eq('brokerage_id',id).eq('user_id',u.id);if(removed.error)throw new Error('Cannot initialize authorization');
  const saved=await s.from('rv_brokerage_oauth_states').insert({state,user_id:u.id,brokerage_id:id,provider,verifier,expected_email:email,expires_at:new Date(Date.now()+600000).toISOString()});if(saved.error)throw new Error('Cannot save authorization');
  const q=new URLSearchParams({client_id:c.id,redirect_uri:env('RV_MAIL_ORIGIN').replace(/\/$/,'')+'/api/rv-mail/brokerage/callback',response_type:'code',scope:c.scope,state,code_challenge:challenge(verifier),code_challenge_method:'S256',prompt:provider==='google'?'consent select_account':'select_account',login_hint:email,...(provider==='google'?{access_type:'offline'}:{response_mode:'query'})});return reply({url:c.auth+'?'+q});
 }
 if(b.action==='connect'){
  const email=String(b.email||'').trim().toLowerCase(),host=String(b.host||'').trim().toLowerCase(),port=Number(b.port),password=String(b.password||'');
  if(!emailOK(email)||!password||password.length>512||b.authorized!==true)throw new Error('Enter an authorized shared mailbox');
  const credentials={email,host,port,password};const transport=await smtpTransport(credentials);try{await transport.verify();}finally{transport.close();}
  await check();const saved=await s.from('rv_brokerage_mailboxes').insert({brokerage_id:id,email,secret:seal(JSON.stringify(credentials),'brokerage:'+id)});if(saved.error)throw new Error('Mailbox already connected or storage unavailable');return reply({ok:true});
 }
 if(b.action==='disconnect'){await check();const pending=await s.from('rv_brokerage_oauth_states').delete().eq('brokerage_id',id);if(pending.error)throw new Error('Cannot cancel pending authorization');const r=await s.from('rv_brokerage_mailboxes').delete().eq('brokerage_id',id).eq('email',String(b.expectedSender||''));if(r.error)throw new Error('Cannot disconnect');return reply({ok:true});}
 if(b.action!=='send')throw new Error('Unknown operation');
 const to=String(b.to||'').trim(),subject=String(b.subject||'').trim(),body=String(b.body||''),requestId=String(b.requestId||'');
 if(!emailOK(to)||!subject||subject.length>180||/[\r\n]/.test(subject)||!body.trim()||body.length>10000||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId))throw new Error('Invalid message');
 const c=await s.from('rv_brokerage_mailboxes').select('*').eq('brokerage_id',id).single();if(c.error||!c.data||c.data.email!==b.expectedSender)throw new Error('Mailbox unavailable or changed');
 if(c.data.provider!=='smtp'){
 const provider=c.data.provider as Provider;if(!['google','microsoft'].includes(provider))throw new Error('Unsupported mailbox');
 const refresh=unseal(c.data.secret,'brokerage:'+id),tokens=await exchange(provider,{grant_type:'refresh_token',refresh_token:refresh});
 if(!tokens.access_token||await identity(provider,tokens.access_token)!==c.data.email)throw new Error('Mailbox identity changed');
 let secret=c.data.secret;
 if(tokens.refresh_token&&tokens.refresh_token!==refresh){secret=seal(tokens.refresh_token,'brokerage:'+id);const changed=await s.from('rv_brokerage_mailboxes').update({secret,updated_at:new Date().toISOString()}).eq('brokerage_id',id).eq('secret',c.data.secret).select('brokerage_id').maybeSingle();if(changed.error||!changed.data)throw new Error('Mailbox changed');}
 const r=await s.rpc('rv147_reserve',{p_user:u.id,p_brokerage:id,p_sender:c.data.email,p_recipient:to,p_subject:subject,p_request:requestId,p_secret:secret});if(r.error)throw new Error('Request already attempted, authorization changed or limit reached');
 let status='unknown';try{const raw=['From: '+c.data.email,'To: '+to,'Subject: =?UTF-8?B?'+Buffer.from(subject).toString('base64')+'?=','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',Buffer.from(body).toString('base64').match(/.{1,76}/g)?.join('\r\n')||''].join('\r\n');
 const sent=await fetch(provider==='google'?'https://gmail.googleapis.com/gmail/v1/users/me/messages/send':'https://graph.microsoft.com/v1.0/me/sendMail',{method:'POST',headers:{Authorization:'Bearer '+tokens.access_token,'Content-Type':'application/json'},body:JSON.stringify(provider==='google'?{raw:Buffer.from(raw).toString('base64url')}:{message:{subject,body:{contentType:'Text',content:body},toRecipients:[{emailAddress:{address:to}}]},saveToSentItems:true}),signal:AbortSignal.timeout(20000)});status=sent.ok?'accepted':sent.status>=500?'unknown':'failed';}catch{status='unknown';}
 const logged=await s.from('rv_brokerage_mail_log').update({status}).eq('id',r.data).eq('brokerage_id',id);return reply({status:logged.error?'unknown':status});
 }
 const credentials=JSON.parse(unseal(c.data.secret,'brokerage:'+id)) as SmtpCredentials;if(credentials.email!==c.data.email)throw new Error('Mailbox identity mismatch');
 const transport=await smtpTransport(credentials);try{
 const r=await s.rpc('rv147_reserve',{p_user:u.id,p_brokerage:id,p_sender:c.data.email,p_recipient:to,p_subject:subject,p_request:requestId,p_secret:c.data.secret});if(r.error)throw new Error('Request already attempted, authorization changed or limit reached');
 let status='unknown';try{const sent=await transport.sendMail({from:c.data.email,to,subject,text:body});status=sent.accepted.length?'accepted':'failed';}catch{status='unknown';}
 const logged=await s.from('rv_brokerage_mail_log').update({status}).eq('id',r.data).eq('brokerage_id',id);if(logged.error)return reply({status:'unknown'});return reply({status});
 }finally{transport.close();}
 }catch{return reply({error:'Operation failed. Verify authorization, mailbox configuration and history before retrying.'},400);}}
