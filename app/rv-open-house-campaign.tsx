'use client';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {getSupabase} from '../lib/supabase';
import type {BuyerGuideChapter} from '../lib/rv-buyer-guide.mjs';
import type {OpenHouseEvent,OpenHouseVisitor} from '../lib/open-house';
type Activity={checkin_id:string;next_step:number;status:string;due_at:string;history:{step:number;status:string;at:string}[];stop_reason?:string};
export default function OpenHouseCampaign({event,visitors,database,onClose,notify}:{event:OpenHouseEvent;visitors:OpenHouseVisitor[];database?:SupabaseClient;onClose:()=>void;notify:(s:string)=>void}){
 const [guide,setGuide]=useState<BuyerGuideChapter[]|null>(null),[activity,setActivity]=useState<Activity[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const endpoint='/api/rv-mail/open-house-campaign';
 async function request(body?:object){
  const token=(await (database??getSupabase())?.auth.getSession())?.data.session?.access_token;
  if(!token)throw new Error('Sign in again.');
  const r=await fetch(endpoint+(body?'':'?event='+encodeURIComponent(event.id)),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify({eventId:event.id,...body})}:{})});
  if(!r.ok)throw new Error((await r.json()).error||'Guide request failed.');
  return r;
 }
 async function load(){const data=await (await request()).json();setGuide(data.guide);setActivity(data.campaigns||[]);}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[event.id]);
 async function run(f:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await f();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function setChapter(i:number,patch:Partial<BuyerGuideChapter>){setGuide(s=>s?s.map((chapter,n)=>n===i?{...chapter,...patch}:chapter):s);}
 return <div className="modalback"><section className="modal" role="dialog" aria-modal="true" aria-label="Buyer’s guide" style={{maxWidth:920,width:'min(96vw,920px)',maxHeight:'90vh',overflowY:'auto'}}>
  <div className="modalhead"><div><h2>Buyer’s guide</h2><p>{event.address}, {event.city}</p></div><button className="btn" onClick={onClose}>Close</button></div>
  {error&&<div className="notice" role="alert">{error}</div>}
  {!guide?<p>{error?'Guide unavailable.':'Loading guide…'}</p>:<>
   <p className="hint">The guide is sent automatically on day three to opted-in visitors. Saved agent photo, agent logo and brokerage logo are included when available. No activation is required.</p>
   {guide.map((chapter,i)=><details className="panel" style={{padding:14,margin:'10px 0'}} key={i}><summary><b>{chapter.title}</b></summary>
    <div className="field"><label>Chapter title</label><input maxLength={48} value={chapter.title} onChange={e=>setChapter(i,{title:e.target.value})}/></div>
    <div className="field"><label>Introduction</label><textarea rows={2} maxLength={220} value={chapter.intro} onChange={e=>setChapter(i,{intro:e.target.value})}/></div>
    {chapter.items.map((item,j)=><div key={j}><div className="field"><label>Topic {j+1}</label><input maxLength={56} value={item[0]} onChange={e=>setChapter(i,{items:chapter.items.map((row,k)=>k===j?[e.target.value,row[1]]:row)})}/></div><div className="field"><label>Topic description</label><textarea rows={3} maxLength={380} value={item[1]} onChange={e=>setChapter(i,{items:chapter.items.map((row,k)=>k===j?[row[0],e.target.value]:row)})}/></div>{chapter.items.length>3&&<button className="btn smallbtn" type="button" onClick={()=>setChapter(i,{items:chapter.items.filter((_,k)=>k!==j)})}>Remove topic {j+1}</button>}</div>)}
    {chapter.items.length<6&&<button className="btn smallbtn" type="button" onClick={()=>setChapter(i,{items:[...chapter.items,['New topic','Add your guidance here.']]})}>Add topic</button>}
   </details>)}
   <div className="actions" style={{margin:'16px 0'}}><button className="btn" disabled={busy} onClick={()=>run(async()=>{const response=await request({action:'preview',guide});const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download='RealVolt-Buyers-Guide.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);})}>Download guide preview</button>
   <button className="btn primary" disabled={busy} onClick={()=>run(async()=>{await request({action:'save-guide',guide});notify('Buyer’s guide saved.');})}>{busy?'Working…':'Save guide'}</button></div>
   <h3>Email activity</h3><button className="btn smallbtn" disabled={busy} onClick={()=>run(load)}>Refresh activity</button>
   {activity.length===0?<p>No visitors enrolled yet.</p>:<div style={{overflowX:'auto'}}><table><thead><tr><th>Visitor</th><th>Status</th><th>Emails accepted</th><th>Next send</th></tr></thead><tbody>{activity.map(c=><tr key={c.checkin_id}><td>{visitors.find(v=>v.id===c.checkin_id)?.visitor_name||'Visitor'}</td><td>{c.status}{c.stop_reason&&<p className="hint">{c.stop_reason}</p>}</td><td>{c.history.filter(h=>h.status==='accepted').length}</td><td>{c.status==='queued'?new Date(c.due_at).toLocaleString():'—'}</td></tr>)}</tbody></table></div>}
  </>}
 </section></div>;
}
