'use client';
import './workspace-theme-157.css';
import './workspace-theme-158.css';
import {useEffect} from 'react';import {getSupabase} from '../lib/supabase';
export const defaultAppearance={primary_color:'#193e32',accent_color:'#da2c00',background_color:'#f6f7f2'};
export type Appearance=typeof defaultAppearance & {panel_color?:string|null};
export function applyAppearance(a:Appearance){const root=document.documentElement;const safe=(s:string,f:string)=>/^#[0-9a-f]{6}$/i.test(s)?s:f;const primary=safe(a.primary_color,defaultAppearance.primary_color),accent=safe(a.accent_color,defaultAppearance.accent_color),bg=safe(a.background_color,defaultAppearance.background_color);const soft=primary.toLowerCase()==='#193e32'?'#e7eddf':'#'+[1,3,5].map(i=>Math.round(parseInt(primary.slice(i,i+2),16)*.1+255*.9).toString(16).padStart(2,'0')).join('');function ink(hex:string){const [r,g,b]=[1,3,5].map(i=>{const v=parseInt(hex.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b>.179?'#13221e':'#ffffff'}const icon=primary.toLowerCase()===defaultAppearance.primary_color||accent.toLowerCase()!==defaultAppearance.accent_color?accent:primary;for(const [k,v] of Object.entries({'--rv-module-icon':icon,'--rv-module-icon-ink':ink(icon),'--green':primary,'--orange':accent,'--primary-ink':ink(primary),'--accent-ink':ink(accent),'--bg':bg,'--theme-soft':safe(a.panel_color||'',soft),'--rv-workspace-sage':safe(a.panel_color||'',soft),'--brand-dark':primary,'--brand-accent':accent,'--rv-panel-ink':ink(safe(a.panel_color||'',soft)),'--workspace-ink':ink(bg)}))root.style.setProperty(k,v);root.classList.add('office-theme')}
export async function loadAppearance(userId:string){
 const db=getSupabase();if(!db||!userId)return {personal:null,base:defaultAppearance as Appearance};
 const [p,m]=await Promise.all([db.from('rv_personal_appearance').select('primary_color,accent_color,background_color,panel_color').eq('user_id',userId).maybeSingle(),db.from('brokerage_members').select('brokerage_id').eq('user_id',userId).maybeSingle()]);
 if(m.error)throw m.error;
 const a=m.data?await db.from('office_appearance').select('primary_color,accent_color,background_color').eq('brokerage_id',m.data.brokerage_id).maybeSingle():null;
 if(a?.error)throw a.error;
 return {personal:p.data as Appearance|null,base:(a?.data||defaultAppearance) as Appearance,error:p.error};
}
export default function OfficeTheme({userId}:{userId:string|null}){useEffect(()=>{let live=true;let seq=0;applyAppearance(defaultAppearance);async function load(){const n=++seq;try{const a=await loadAppearance(userId||'');if(live&&n===seq)applyAppearance(a.personal||a.base)}catch{if(live&&n===seq)applyAppearance(defaultAppearance)}}void load();window.addEventListener('realvolt:theme',load);window.addEventListener('focus',load);return()=>{live=false;window.removeEventListener('realvolt:theme',load);window.removeEventListener('focus',load);applyAppearance(defaultAppearance)}},[userId]);return null}
