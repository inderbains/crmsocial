'use client';
import {useEffect,useId,useRef,useState,type ReactNode} from 'react';
import styles from './SmartInbox037.module.css';

export type InboxKey='reminders'|'upcoming'|'activity'|'clients'|'new'|'review'|'workflow'|'completed'|'accepted'|'sold';
export type InboxItem={id:string;title:string;detail:string;onOpen:()=>void;unread?:boolean;progress?:number;occurredAt?:string};
export type InboxTab={key:InboxKey;label:string;count:number;items:InboxItem[];empty:string;unreadCount?:number;history?:{label:string;empty:string;items:InboxItem[]}};
/** Shared display-only inbox: no open tab on first render, no changes to financial permissions. */
export default function SmartInbox037({tabs,ariaLabel,autoOpenUnread=false,preferredUnreadTab,scrollAll=false,headerAction}: {tabs:InboxTab[];ariaLabel:string;autoOpenUnread?:boolean;preferredUnreadTab?:InboxKey;scrollAll?:boolean;headerAction?:ReactNode}){
 const [selected,setSelected]=useState<InboxKey|null>(null);
 const didAutoOpen=useRef(false);
 useEffect(()=>{
  if(autoOpenUnread&&!didAutoOpen.current&&preferredUnreadTab&&tabs.some(t=>t.key===preferredUnreadTab&&(t.unreadCount||0)>0)){
   didAutoOpen.current=true;
   setSelected(current=>current||preferredUnreadTab);
  }
 },[autoOpenUnread,preferredUnreadTab,tabs]);
 const [expanded,setExpanded]=useState(false);
 const [showHistory,setShowHistory]=useState(false);
 const selectedTab=tabs.find(t=>t.key===selected);
 const historyActive=Boolean(showHistory&&selectedTab?.history?.items.length);
 const shownItems=historyActive?selectedTab!.history!.items:selectedTab?.items||[];
 const shownEmpty=historyActive?selectedTab!.history!.empty:selectedTab?.empty;
 const displayedItems=scrollAll?shownItems:historyActive?shownItems.slice(0,expanded?shownItems.length:3):selectedTab?.items.slice(0,expanded?25:3)||[];
 const panelId=useId();
 const resultsRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(resultsRef.current)resultsRef.current.scrollTop=0},[selected,historyActive]);
 return <div className={styles.inbox} aria-label={ariaLabel}>
  <div className={headerAction?styles.inboxHeader:undefined}>
  <div className={styles.tabs} role="group" aria-label={ariaLabel+' categories'}>
   {tabs.map(t=><button key={t.key} type="button" className={`${styles.tab} ${selected===t.key?styles.active:''} ${t.key==='sold'?styles.tabSold:''}`} aria-pressed={selected===t.key} aria-controls={panelId} onClick={()=>{setSelected(s=>s===t.key?null:t.key);setExpanded(false);setShowHistory(false)}}>
    <span>{t.label}</span>{t.count>0&&<span className={styles.count} aria-label={`${t.count} items`}>{t.count>99?'99+':t.count}</span>}{Boolean(t.unreadCount)&&<span className={styles.tabUnread} aria-label={`${t.unreadCount} new updates`} title={`${t.unreadCount} new updates`}/>}
   </button>)}
  </div>
  {headerAction}
  </div>
  <div className={styles.results} id={panelId} ref={resultsRef} aria-live="polite" role={scrollAll?"region":undefined} aria-label={scrollAll?ariaLabel+' list':undefined} tabIndex={scrollAll?0:undefined}>
   {!selectedTab?<p className={styles.empty}>Select a category to see updates.</p>:
    <>{shownItems.length?<>{displayedItems.map(x=><button type="button" key={x.id} onClick={x.onOpen} className={`${styles.item} ${x.unread?styles.unread:''} ${selected==='sold'?styles.itemSold:''}`} title={x.title}>
     <span className={styles.dot} aria-hidden="true"/><span className={styles.itemText}><strong>{x.title}</strong><small>{x.detail}</small>{typeof x.progress==='number'&&<span className={styles.progressTrack}><span className={styles.progressFill} style={{width:`${Math.max(0,Math.min(100,x.progress))}%`}}/></span>}</span><span className={styles.chevron} aria-hidden="true">›</span>
    </button>)}{!scrollAll&&shownItems.length>3&&<button type="button" className={styles.moreButton} onClick={()=>setExpanded(v=>!v)}>{expanded?'Show fewer':`View more (${shownItems.length})`}</button>}</>:<p className={styles.empty}>{shownEmpty}</p>}
    {!!selectedTab.history?.items.length&&<button type="button" className={styles.moreButton} aria-pressed={historyActive} onClick={()=>{setShowHistory(v=>!v);setExpanded(false)}}>{historyActive?'Back to outstanding reminders':`${selectedTab.history.label} (${selectedTab.history.items.length})`}</button>}</>}
  </div>
 </div>;
}

