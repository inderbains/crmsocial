'use client';
import {useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type Member={userId:string;name:string;role:string;baseEmail:string|null;eligible:boolean;address:string|null;enabled:boolean};
type Data={domain:string|null;ready:boolean;sharedAddress:string|null;members:Member[]};
async function api(body?:object):Promise<Data>{
 const session=(await getSupabase()?.auth.getSession())?.data.session;
 if(!session)throw new Error('Sign in again');
 const r=await fetch('/api/rv-mail/brokerage-agent-addresses/',{method:body?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},cache:'no-store',...(body?{body:JSON.stringify(body)}:{})});
 const data=await r.json();if(!r.ok)throw new Error(data.error||'Agent addresses unavailable');return data;
}
export default function BrokerageAgentAddresses({onChange=()=>{}}:{onChange?:()=>void}={}){
 const [data,setData]=useState<Data|null>(null),[member,setMember]=useState(''),[local,setLocal]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function load(){setData(await api());}
 useEffect(()=>{let current=true;api().then(x=>{if(current)setData(x)}).catch(e=>{if(current)setError(e.message)});return()=>{current=false}},[]);
 async function run(body:object){if(busy)return;setBusy(true);setError('');try{await api(body);await load();setLocal('');setMember('');onChange();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 const agents=(data?.members||[]).filter(m=>m.role==='agent');
 const eligible=agents.filter(m=>m.eligible&&!m.address);
 return <section className="rvms-card rvms-agent-mailboxes">
  <div className="rvms-card-head"><h3>Agent email addresses</h3></div>
  <p>Assign private addresses under your verified domain. Agents choose their sending address in Email Settings; both addresses receive into their own Inbox once incoming mail is active.</p>
  {error&&<p role="alert">{error}</p>}
  {!data?<button type="button" className="btn" disabled={busy} onClick={()=>void load().catch(e=>setError(e.message))}>Refresh addresses</button>:<>
   {!data.ready?<p>Verify your domain and create the brokerage sending mailbox before assigning agent addresses.</p>:<form onSubmit={e=>{e.preventDefault();void run({action:'assign',userId:member,local})}} className="rvm-form">
    <label className="rvm-field"><span>Agent</span><select required value={member} onChange={e=>{const id=e.target.value;setMember(id);setLocal(eligible.find(x=>x.userId===id)?.baseEmail?.split('@')[0]||'')}}><option value="">Select an agent</option>{eligible.map(m=><option value={m.userId} key={m.userId}>{m.name} — {m.baseEmail}</option>)}</select></label>
    <label className="rvm-field"><span>Private mailbox name</span><div className="rvms-email-field"><input required value={local} maxLength={64} onChange={e=>setLocal(e.target.value)} placeholder="firstname" style={{minWidth:0,flex:1}}/><b>@{data.domain}</b></div></label>
    <p className="hint">The shared office address {data.sharedAddress} and reserved names cannot be used. Retired addresses are not reassigned to different agents.</p>
    <div className="rvms-actions"><button type="submit" className="btn primary" disabled={busy||!member||!local}>Assign address</button></div>
   </form>}
   {agents.length>0&&<div style={{overflowX:'auto',marginTop:16}}><table className="rvms-agent-table"><thead><tr><th>Agent</th><th>RealVolt mailbox</th><th>Assigned domain address</th><th>Action</th></tr></thead><tbody>{agents.map(m=><tr key={m.userId}><td>{m.name}</td><td>{m.baseEmail||'Not yet activated'}</td><td>{m.address||'Not assigned'}{m.address&&<p className="hint">{m.enabled?'Selected for sending':'Using RealVolt for sending'}</p>}</td><td>{m.address&&<button type="button" className="btn smallbtn" disabled={busy} onClick={()=>{if(confirm('Retire this private address? Future sending and receiving at this address stops. Existing messages remain private.'))void run({action:'revoke',userId:m.userId});}}>Retire address</button>}</td></tr>)}</tbody></table></div>}
  </>}
 </section>;
}


