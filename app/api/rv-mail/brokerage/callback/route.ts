import {db,env,exchange,identity,seal,type Provider} from '@/lib/rv-mail-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const origin=env('RV_MAIL_ORIGIN');
 const finish=(status:string)=>Response.redirect(new URL('/workspace?brokerageMail='+status,origin),303);
 try{
 const q=new URL(req.url).searchParams,state=q.get('state');if(!state)return finish('failed');
 const s=db(),r=await s.from('rv_brokerage_oauth_states').delete().eq('state',state).gt('expires_at',new Date().toISOString()).select('*').maybeSingle();
 if(r.error||!r.data||q.has('error')||!q.get('code'))return finish('failed');
 const row=r.data,provider=row.provider as Provider;
 const authorized=async()=>{const a=await s.rpc('rv147_admin',{p_user:row.user_id,p_brokerage:row.brokerage_id});return !a.error&&a.data===true;};
 if(!await authorized())return finish('failed');
 const token=await exchange(provider,{grant_type:'authorization_code',code:q.get('code')!,code_verifier:row.verifier,redirect_uri:origin.replace(/\/$/,'')+'/api/rv-mail/brokerage/callback'});
 const scopes=String(token.scope||'').toLowerCase().split(/\s+/);if(!token.refresh_token||!token.access_token||!scopes.some(x=>provider==='google'?x==='https://www.googleapis.com/auth/gmail.send':x==='mail.send'||x==='https://graph.microsoft.com/mail.send'))return finish('failed');
 const email=await identity(provider,token.access_token);if(email!==row.expected_email||!await authorized())return finish('failed');
 const saved=await s.from('rv_brokerage_mailboxes').insert({brokerage_id:row.brokerage_id,email,provider,secret:seal(token.refresh_token,'brokerage:'+row.brokerage_id)});
 return finish(saved.error?'failed':'connected');
 }catch{return finish('failed');}
}
