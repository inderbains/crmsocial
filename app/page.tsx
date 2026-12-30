'use client';
import {useEffect,useState} from 'react';
import MarketingLanding from '@/components/rv-marketing/MarketingLanding';
import BrokerageActivation from '@/components/rv-marketing/BrokerageActivation';
import AcceptInvitation from './accept-invitation/page';
export default function HomePage(){
 const [route,setRoute]=useState<'home'|'register'|'activate'|'agent'|'blocked'|null>(null);
 useEffect(()=>{const u=new URL(window.location.href),h=new URLSearchParams(u.hash.slice(1)),q=u.searchParams;const mode=q.get('rv_brokerage');
 if(q.get('rv_agent')==='activate'){setRoute('agent');return;}
 if(q.has('onboard')||q.has('invite')||q.has('token_hash')||(h.has('token_hash')&&mode!=='activate')||['invite','magiclink'].includes(q.get('type')||h.get('type')||'')&&mode!=='activate'){window.history.replaceState(null,'',u.pathname);setRoute('blocked');return;}
 // Older connector deployments returned to the public root. Forward only known result flags, never OAuth codes or tokens.
 if(q.has('meta')||q.has('google_ads')){const result=new URLSearchParams();for(const key of ['meta','google_ads']){const value=q.get(key);if(value&&['connected','cancelled','expired','unauthorized','failed','invalid_state','denied'].includes(value))result.set(key,value);}if(result.has('meta')&&q.get('meta_scope')==='brokerage')result.set('meta_scope','brokerage');if(result.size){window.location.replace('/workspace/?'+result.toString());return;}}
 setRoute(mode==='activate'?'activate':mode==='register'?'register':'home');},[]);
 if(!route)return <main aria-busy="true" style={{padding:32,color:'#193e32'}}>Opening RealVolt…</main>;
 if(route==='blocked')return <main style={{padding:32,color:'#193e32'}}><h1>Invitation unavailable</h1><p>This is an old invitation. Ask your brokerage administrator to send a fresh activation link.</p></main>;
 if(route==='agent')return <AcceptInvitation/>;
 return route==='home'?<MarketingLanding/>:<BrokerageActivation mode={route}/>;
}
