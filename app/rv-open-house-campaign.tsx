'use client';
import {useEffect,useState} from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import {getSupabase} from '../lib/supabase';
import {stepTitles,renderCampaignText,type CampaignStep} from '../lib/rv-open-house-campaign-config.mjs';
import type {BuyerGuideChapter,GuideBranding} from '../lib/rv-buyer-guide.mjs';
import type {OpenHouseEvent,OpenHouseVisitor} from '../lib/open-house';
type Settings={enabled:boolean;mailing_address:string;steps:CampaignStep[];guide:BuyerGuideChapter[];guide_branding:GuideBranding};
type Campaign={checkin_id:string;next_step:number;status:string;due_at:string;history:{step:number;status:string;at:string}[];stop_reason?:string};
export default function OpenHouseCampaign({event,visitors,database,onClose,notify}:{event:OpenHouseEvent;visitors:OpenHouseVisitor[];database?:SupabaseClient;onClose:()=>void;notify:(s:string)=>void}){
 const [settings,setSettings]=useState<Settings|null>(null),[campaigns,setCampaigns]=useState<Campaign[]>([]),[live,setLive]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[savedEnabled,setSavedEnabled]=useState(false);
 const endpoint='/api/rv-mail/open-house-campaign';
 async function request(body?:object){
  const token=(await (database??getSupabase())?.auth.getSession())?.data.session?.access_token;
  if(!token)throw new Error('Sign in again.');
  const r=await fetch(endpoint+(body?'':'?event='+encodeURIComponent(event.id)),{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify({eventId:event.id,...body})}:{})});
  if(!r.ok)throw new Error((await r.json()).error||'Campaign request failed.');
  return r;
 }
 async function load(){const data=await (await request()).json();setSettings(data.settings);setSavedEnabled(data.settings.enabled);setCampaigns(data.campaigns||[]);setLive(data.live);}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[event.id]);
 async function run(f:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await f();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 function setStep(i:number,patch:Partial<CampaignStep>){setSettings(s=>s?{...s,steps:s.steps.map((step,n)=>n===i?{...step,...patch}:step)}:s);}
 function setChapter(i:number,patch:Partial<BuyerGuideChapter>){setSettings(s=>s?{...s,guide:s.guide.map((chapter,n)=>n===i?{...chapter,...patch}:chapter)}:s);}
 return <div className="modalback"><section className="modal" role="dialog" aria-modal="true" aria-label="Open house email campaign" style={{maxWidth:920,width:'min(96vw,920px)',maxHeight:'90vh',overflowY:'auto'}}>
  <div className="modalhead"><div><h2>Open house email campaign</h2><p>{event.address}, {event.city}</p></div><button className="btn" onClick={onClose}>Close</button></div>
  {error&&<div className="notice" role="alert">{error}</div>}
  {!settings?<p>{error?'Settings unavailable.':'Loading campaign…'}</p>:<>
   <div className="panel" style={{marginBottom:16,padding:16}}>
    <label><input type="checkbox" checked={settings.enabled} disabled={!live||busy} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/> Enable five-email follow-up</label>
    <p className="hint">Only new, opted-in visitors eligible for automatic thank-you emails are enrolled. No previous visitors are added. Existing active sequences keep their saved template. Disabling stops active sequences.</p>
    {!event.auto_thank_you&&<p className="notice">First enable thank-you emails in Edit open house.</p>}
    {!live&&<p className="notice">Managed mail delivery is paused.</p>}
    <div className="field"><label>Business mailing address (included in every email)</label><textarea maxLength={500} rows={2} value={settings.mailing_address} onChange={e=>setSettings({...settings,mailing_address:e.target.value})} placeholder="Brokerage street address, city, province and postal code"/></div>
   </div>
   <h3>Email sequence</h3><p className="hint">Days are measured from check-in. Use {'{{property}}'}, {'{{first_name}}'}, {'{{agent_name}}'} or {'{{brokerage}}'} in your message.</p>
   {settings.steps.map((step,i)=><details key={i} className="panel" style={{padding:14,margin:'10px 0'}} open={i===0?true:undefined}><summary><b>{i+1}. {stepTitles[i]}</b> — {step.day===0?'Immediately':'Day '+step.day} {step.enabled?'':'(disabled)'}</summary>
    <div className="field"><label><input type="checkbox" checked={step.enabled} disabled={i===0} onChange={e=>setStep(i,{enabled:e.target.checked})}/> Send this email</label></div>
    <div className="field"><label>Day after check-in</label><input type="number" min={i===0?0:1} max={60} disabled={i===0} value={step.day} onChange={e=>setStep(i,{day:Number(e.target.value)})}/></div>
    <div className="field"><label>Subject</label><input maxLength={180} value={step.subject} onChange={e=>setStep(i,{subject:e.target.value})}/></div>
    <div className="field"><label>Message</label><textarea rows={4} maxLength={2500} value={step.body} onChange={e=>setStep(i,{body:e.target.value})}/></div>
    {i===0&&<p className="hint">Public MLS PDF attached (large files use a public sheet link).</p>}{i===2&&<p className="hint">The brokerage-branded buyer's guide is attached automatically.</p>}
    <details><summary>Preview personalized text</summary><p><b>{renderCampaignText(step,event,{visitor_name:'Sample Visitor'}).subject}</b></p><p style={{whiteSpace:'pre-wrap'}}>{renderCampaignText(step,event,{visitor_name:'Sample Visitor'}).text}</p><p className="hint">Your name, brokerage, contact details, mailing address and unsubscribe link are appended automatically.</p></details>
   </details>)}
   <h3>Buyer's guide</h3><p className="hint">Edit the seven chapters for this open house (three to six topics per chapter). The PDF uses your saved contact information. Choose which saved public profile images to include.</p>
   <div className="panel" style={{padding:14,margin:"10px 0"}}><h4>Guide branding</h4>{([["headshot","Agent headshot from My Profile"],["agentLogo","Agent logo from My Profile"],["brokerageLogo","Brokerage logo from brokerage letterhead"]] as const).map(([key,label])=><div className="field" key={key}><label><input type="checkbox" checked={settings.guide_branding[key]} onChange={e=>setSettings(s=>s?{...s,guide_branding:{...s.guide_branding,[key]:e.target.checked}}:s)}/> {label}</label></div>)}<p className="hint">The preview shows a labelled placeholder for selected but missing images. Actual emails omit missing or unreadable images. Save your public headshot and logo in My Profile.</p></div>
   {settings.guide.map((chapter,i)=><details className="panel" style={{padding:14,margin:'10px 0'}} key={i}><summary><b>{chapter.title}</b></summary>
    <div className="field"><label>Chapter title</label><input maxLength={48} value={chapter.title} onChange={e=>setChapter(i,{title:e.target.value})}/></div>
    <div className="field"><label>Introduction</label><textarea rows={2} maxLength={220} value={chapter.intro} onChange={e=>setChapter(i,{intro:e.target.value})}/></div>
    {chapter.items.map((item,j)=><div key={j}><div className="field"><label>Topic {j+1}</label><input maxLength={56} value={item[0]} onChange={e=>setChapter(i,{items:chapter.items.map((row,k)=>k===j?[e.target.value,row[1]]:row)})}/></div><div className="field"><label>Topic description</label><textarea rows={3} maxLength={380} value={item[1]} onChange={e=>setChapter(i,{items:chapter.items.map((row,k)=>k===j?[row[0],e.target.value]:row)})}/></div>{chapter.items.length>3&&<button className="btn smallbtn" type="button" onClick={()=>setChapter(i,{items:chapter.items.filter((_,k)=>k!==j)})}>Remove topic {j+1}</button>}</div>)}
   {chapter.items.length<6&&<button className="btn smallbtn" type="button" onClick={()=>setChapter(i,{items:[...chapter.items,['New topic','Add your guidance here.']]})}>Add topic</button>}
   <p className="hint">Preview before saving. Pages with financial tables have less space.</p>
   </details>)}
   <div className="actions" style={{margin:'16px 0'}}><button className="btn" disabled={busy} onClick={()=>run(async()=>{const response=await request({action:'preview',guide:settings.guide,guide_branding:settings.guide_branding});const url=URL.createObjectURL(await response.blob());const a=document.createElement('a');a.href=url;a.download='RealVolt-Buyers-Guide.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);})}>Download buyer's guide preview</button>
   <button className="btn primary" disabled={busy} onClick={()=>run(async()=>{if(settings.enabled&&!savedEnabled&&!confirm('Enable automated emails for new opted-in visitors only?'))return;if(!settings.enabled&&savedEnabled&&!confirm('Stop active follow-ups for this open house?'))return;await request({action:'save',...settings});await load();notify('Open house campaign settings saved.');})}>{busy?'Working…':'Save campaign'}</button></div>
   <h3>Campaign activity</h3><div className="actions"><button className="btn smallbtn" disabled={busy} onClick={()=>run(load)}>Refresh activity</button></div>
   <p className="hint">Replies arriving in RealVolt and unsubscribes stop future messages. External replies may require a manual stop. Accepted means submitted to the email provider, not proof of delivery.</p>
   {campaigns.length===0?<p>No visitors enrolled yet.</p>:<div style={{overflowX:'auto'}}><table><thead><tr><th>Visitor</th><th>Status</th><th>Messages accepted</th><th>Next send</th><th>Action</th></tr></thead><tbody>{campaigns.map(c=><tr key={c.checkin_id}><td>{visitors.find(v=>v.id===c.checkin_id)?.visitor_name||'Visitor'}</td><td>{c.status}{c.stop_reason&&<p className="hint">{c.stop_reason}</p>}</td><td>{c.history.filter(h=>h.status==='accepted').length} / 5</td><td>{c.status==='queued'?new Date(c.due_at).toLocaleString():'—'}</td><td>{['queued','processing'].includes(c.status)&&<button className="btn smallbtn" disabled={busy} onClick={()=>run(async()=>{if(!confirm('Stop future messages? A message already submitted cannot be recalled.'))return;await request({action:'stop',checkinId:c.checkin_id});await load();})}>Stop</button>}</td></tr>)}</tbody></table></div>}
  </>}
 </section></div>;
}
