'use client';
import {useEffect,useState} from 'react';
import {getSupabase} from '../lib/supabase';
type Brand={name:string;color:string;logo:string;mime:string;address?:string;manager_name?:string;manager_override?:string};
const initial:Brand={name:'',color:'#193e32',logo:'',mime:''};
export default function BrokerageEmailBrand({brokerageId,notify}:{brokerageId:string;notify:(s:string)=>void}){
 const [brand,setBrand]=useState(initial),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[manager,setManager]=useState('');
 const db=getSupabase();
 useEffect(()=>{let live=true;setLoaded(false);if(!db)return;db.rpc('rv188_brand_get',{p_brokerage:brokerageId}).then(r=>{if(!live)return;if(r.error)setError('Email branding unavailable. Install the onboarding migration or check access.');else{setBrand(r.data as Brand);setManager(r.data.manager_override||'');setLoaded(true);setError('')}});return()=>{live=false}},[db,brokerageId]);
 async function logo(file:File){
  if(!['image/png','image/jpeg'].includes(file.type)||file.size>512*1024){setError('Choose a PNG or JPEG logo smaller than 512 KB.');return;}
  setBusy(true);setError('');
  try{const encoded=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=reject;reader.readAsDataURL(file)});if(!encoded)throw Error();setBrand(v=>({...v,logo:encoded,mime:file.type}));}catch{setError('Could not read logo.')}finally{setBusy(false)}
 }
 async function save(){
  if(!db||!loaded)return;setBusy(true);setError('');
  try{const r=await db.rpc('rv188_brand_save',{p_brokerage:brokerageId,p_color:brand.color,p_logo:brand.logo,p_mime:brand.mime});if(r.error)throw r.error;setBrand(r.data as Brand);notify('Brokerage email and document branding saved.');}catch(e){setError(typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Could not save branding.')}finally{setBusy(false)}
 }
 async function saveManager(){
  if(!db||!loaded||brand.manager_override===undefined)return;setBusy(true);setError('');
  try{const r=await db.rpc('rv204_letterhead_save',{p_brokerage:brokerageId,p_manager_name:manager});if(r.error)throw r.error;setBrand(v=>({...v,address:r.data.address,manager_name:r.data.manager_name,manager_override:r.data.manager_override}));setManager(r.data.manager_override||'');notify('Brokerage letterhead manager saved.');}catch(e){setError(typeof e==='object'&&e!==null&&'message' in e?String(e.message):'Could not save manager.')}finally{setBusy(false)}
 }
 return <section className="panel" style={{marginTop:20}}><h2>Brokerage branding &amp; letterhead</h2><p>Use your brokerage's own logo and brand color in onboarding emails, lawyer emails, commission instruction reports and completion letters. The brokerage name is taken from the registered brokerage. A verified enabled custom domain is used when managed outbound sending is live; otherwise RealVolt sends on your behalf.</p>{error&&<p role="alert">{error}</p>}{loaded&&<><div style={{border:'1px solid #cbd8cc',borderRadius:12,padding:20,maxWidth:480,background:'#fff',color:'#193e32',borderTop:'5px solid '+brand.color}}>
 {brand.logo&&['image/png','image/jpeg'].includes(brand.mime)&&<img src={'data:'+brand.mime+';base64,'+brand.logo} alt="Brokerage email logo preview" style={{maxWidth:150,maxHeight:100,objectFit:'contain',display:'block',marginBottom:12}}/>}<strong>{brand.name}</strong><h3>You're invited to join {brand.name}</h3><span style={{display:'inline-block',padding:'10px 16px',background:brand.color,color:(parseInt(brand.color.slice(1,3),16)*.299+parseInt(brand.color.slice(3,5),16)*.587+parseInt(brand.color.slice(5,7),16)*.114)>155?'#17251f':'white',borderRadius:8}}>Review &amp; accept invitation</span><p style={{fontSize:12}}>Powered by RealVolt</p></div>
 <div className="actions" style={{marginTop:16}}><label>Brokerage logo (PNG or JPEG, max 512 KB)<input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void logo(f)}}/></label>{brand.logo&&<button type="button" className="btn" disabled={busy} onClick={()=>setBrand(v=>({...v,logo:'',mime:''}))}>Remove logo</button>}<label>Email brand color<input type="color" value={brand.color} onChange={e=>setBrand(v=>({...v,color:e.target.value}))}/></label></div><button type="button" className="btn primary" disabled={busy} onClick={()=>void save()}>Save email branding</button><div style={{marginTop:24,borderTop:'1px solid #dce4d8',paddingTop:20}}><h3>Brokerage letterhead</h3><p><strong>{brand.name}</strong><br/>{brand.address||'Add the brokerage address in Brokerage settings.'}</p>{brand.manager_override===undefined?<p role="status">Install RealVolt migration 204 to enable the manager sign-off.</p>:<><label>Manager name for brokerage letters<input value={manager} maxLength={150} onChange={e=>setManager(e.target.value)} placeholder={brand.manager_name||'Enter manager name'} disabled={busy}/></label><p className="hint">Leave blank to use the registered administrator if there is only one eligible administrator. Otherwise the letter uses Brokerage Management. Current sign-off: {brand.manager_name||'Brokerage Management'}.</p><button type="button" className="btn primary" disabled={busy} onClick={()=>void saveManager()}>Save letterhead manager</button></>}</div></>}</section>;
}


