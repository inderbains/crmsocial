'use client';

import {useEffect, useRef, useState} from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Building2, CalendarDays, Check,
  CheckCircle2, ChevronRight, FileCheck2, FileText, Home, LayoutDashboard,
  LockKeyhole, Mail, Menu, PenLine, Phone, QrCode, Sparkles, Users, X,
} from 'lucide-react';
import RealVoltLogo from '@/components/rv-brand/RealVoltLogo';
import {technologyProducts, type TechnologyProduct, type TechnologySlug} from './technology-content';
import styles from './TechnologyShowcase.module.css';

const icons = {crm:Users, transactions:FileCheck2, signvolt:PenLine, marketing:Home, brokerage:Building2} as const;
const samplePhoto = '/realvolt-listing-demo.webp';

function ListingPhoto({className = ''}: {className?: string}) {
  // The optimized local concept photo is only 1 file and can be reused in both demos.
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={samplePhoto} alt="" width={1100} height={733} loading="lazy" decoding="async"/>;
}

/** Native scrolling; never intercept wheel/touch or change the scroll position. */
export function ScrollMotion() {
  useEffect(() => {
    const root = document.querySelector<HTMLElement>('[data-rv-scroll-root]');
    if (!root) return;
    const elements = Array.from(root.querySelectorAll<HTMLElement>('[data-rv-motion]'));
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const progress = root.querySelector<HTMLElement>('[data-rv-page-progress]');
    let raf = 0;
    const previousScrollBehavior = document.documentElement.style.scrollBehavior;
    function paint() {
      raf = 0;
      document.documentElement.style.scrollBehavior = preference.matches ? 'auto' : 'smooth';
      const viewport = Math.max(window.innerHeight, 1);
      for (const element of elements) {
        // The wrapper itself is never transformed, so its position remains stable.
        const bounds = element.getBoundingClientRect();
        const centre = bounds.top + bounds.height / 2;
        const distance = Math.min(1, Math.abs(centre - viewport * 0.52) / (viewport * .72));
        const focus = 1 - distance;
        const eased = focus * focus * (3 - 2 * focus);
        const shift = Math.max(-28, Math.min(28, (viewport * .52 - centre) * .052));
        element.dataset.rvActive = String(bounds.bottom > 0 && bounds.top < viewport);
        element.style.setProperty('--rv-scale', preference.matches ? '1' : (0.84 + eased * .19).toFixed(3));
        element.style.setProperty('--rv-shift', preference.matches ? '0px' : shift.toFixed(1) + 'px');
        element.style.setProperty('--rv-focus', preference.matches ? '1' : eased.toFixed(3));
      }
      const scrollable = Math.max(1, document.documentElement.scrollHeight - viewport);
      if (progress) progress.style.transform = 'scaleX(' + Math.max(0, Math.min(1, window.scrollY / scrollable)).toFixed(4) + ')';
    }
    function schedule() {if (!raf) raf = window.requestAnimationFrame(paint);}
    schedule();
    window.addEventListener('scroll', schedule, {passive:true});
    window.addEventListener('resize', schedule);
    preference.addEventListener('change', schedule);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(root);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      preference.removeEventListener('change', schedule);
      observer?.disconnect();
      document.documentElement.style.scrollBehavior = previousScrollBehavior;
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}

function WindowBar({title}: {title: string}) {
  return <div className={styles.windowBar}>
    <div className={styles.windowDots}><i/><i/><i/></div><strong>{title}</strong><span className={styles.windowBadge}>Demo</span>
  </div>;
}
function Tag({children, tone = 'green'}: {children: React.ReactNode; tone?: 'green'|'orange'|'neutral'}) {
  return <span className={styles.tag} data-tone={tone}>{children}</span>;
}
function MiniLine({wide = false}: {wide?: boolean}) {
  return <div className={styles.miniLine} data-wide={wide}/>;
}

function CrmScene() {
  return <>
    <div className={styles.desktopMock}>
      <WindowBar title="RealVolt CRM"/>
      <div className={styles.dashboard}>
        <div className={styles.demoSidebar}><RealVoltLogo size="small"/><span><LayoutDashboard size={14}/> Overview</span><span className={styles.demoSelected}><Users size={14}/> Pipeline</span><span><CalendarDays size={14}/> Tasks</span><span><Mail size={14}/> Contact</span></div>
        <div className={styles.dashContent}>
          <div className={styles.dashTitle}><div><small>YOUR WORKSPACE</small><b>Lead pipeline</b></div><Tag>Live overview</Tag></div>
          <div className={styles.stats}><div><small>New leads</small><strong>12</strong></div><div><small>Follow-ups</small><strong>8</strong></div><div><small>Active clients</small><strong>24</strong></div></div>
          <div className={styles.pipeline}>
            {[{name:'New',people:['Amelia K.','Jordan P.']},{name:'Contacted',people:['Morgan L.','Taylor R.']},{name:'Showing',people:['Alex M.','Sam C.']}].map((column,i)=><div key={column.name}><div className={styles.pipelineTitle}><i data-stage={i}/>{column.name}</div>{column.people.map((person,j)=><div key={person} className={styles.leadCard}><span className={styles.avatar} data-stage={(i+j)%3}>{person.slice(0,1)}</span><div><b>{person}</b><small>{j===0?'Buyer inquiry':'Follow-up'}</small></div></div>)}</div>)}
          </div>
        </div>
      </div>
    </div>
    <div className={styles.floatCard}><span className={styles.floatIcon}><Phone size={21}/></span><div><b>Follow-up reminder</b><small>New buyer inquiry</small></div><CheckCircle2 size={19}/></div>
  </>;
}
function TransactionScene() {
  return <>
    <div className={styles.desktopMock}>
      <WindowBar title="Transaction workspace"/>
      <div className={styles.transactionBody}>
        <div className={styles.transactionProperty}><ListingPhoto/><div><small>DEAL FILE</small><b>Westwood Residence</b><Tag tone="orange">Accepted offer</Tag></div></div>
        <div className={styles.steps}>{['Listing','Offer','Review','Closing'].map((step,i)=><div key={step}><span data-complete={i<2}>{i<2?<Check size={14}/>:i+1}</span><small>{step}</small></div>)}</div>
        <div className={styles.taskList}>{['Purchase contract','Commission details','Title and disclosure','Closing documents'].map((task,i)=><div key={task}><FileText size={16}/><b>{task}</b><Tag tone={i<2?'green':i===2?'orange':'neutral'}>{i<2?'Complete':i===2?'Review':'Pending'}</Tag></div>)}</div>
      </div>
    </div>
    <div className={styles.floatCard}><span className={styles.floatIcon}><FileCheck2 size={23}/></span><div><b>Document submitted</b><small>Ready for review</small></div><CheckCircle2 size={19}/></div>
  </>;
}
function SignScene() {
  return <>
    <div className={`${styles.desktopMock} ${styles.signMock}`}>
      <WindowBar title="SignVolt"/>
      <div className={styles.signBody}>
        <div className={styles.document}><div className={styles.paperHead}><FileText size={24}/><strong>Agreement</strong></div><MiniLine wide/><MiniLine/><MiniLine wide/><div className={styles.paperRule}/><MiniLine wide/><MiniLine wide/><MiniLine/><div className={styles.signature}><span>Sample signature</span><PenLine size={19}/></div><small>Illustrative document</small></div>
        <div className={styles.signTrack}><Tag>Signing request</Tag><strong>Signing progress</strong>{['Prepared','Sent','Viewed','Signed'].map((label,i)=><div className={styles.signRow} key={label}><span data-sign={i}><Check size={12}/></span><div><b>{label}</b><small>{i===3?'Completed':'Recorded'}</small></div></div>)}</div>
      </div>
    </div>
    <div className={styles.floatCard}><span className={styles.floatIcon}><CheckCircle2 size={23}/></span><div><b>Signing complete</b><small>Your document is ready</small></div><FileCheck2 size={20}/></div>
  </>;
}
function MarketingScene() {
  return <>
    <div className={`${styles.desktopMock} ${styles.marketMock}`}>
      <WindowBar title="RealVolt Social Studio"/>
      <div className={styles.marketingBody}><div className={styles.listingPost}><ListingPhoto/><div><small>FEATURED PROPERTY</small><b>Westwood Residence</b><span>Modern living, beautifully connected.</span></div></div><div className={styles.marketTools}><Tag tone="orange">Your branding</Tag><strong>Content studio</strong><div><Sparkles size={18}/> Listing post</div><div><CalendarDays size={18}/> Content calendar</div><div><QrCode size={18}/> Open house QR</div></div></div>
    </div>
    <div className={styles.phoneMock}><div className={styles.phoneNotch}/><ListingPhoto/><div className={styles.phoneBody}><RealVoltLogo size="small"/><strong>Open house</strong><small>Westwood Residence</small><div className={styles.phoneQr}><QrCode size={48}/></div><span>Visitor registration</span></div></div>
  </>;
}
function BrokerageScene() {
  return <>
    <div className={styles.desktopMock}>
      <WindowBar title="Brokerage workspace"/>
      <div className={styles.dashboard}><div className={styles.demoSidebar}><RealVoltLogo size="small"/><span className={styles.demoSelected}><LayoutDashboard size={14}/> Overview</span><span><Users size={14}/> Agents</span><span><FileCheck2 size={14}/> Back Office</span><span><Building2 size={14}/> Trust</span></div>
        <div className={styles.dashContent}><div className={styles.dashTitle}><div><small>BROKERAGE OVERVIEW</small><b>Office activity</b></div><Tag>Office</Tag></div><div className={styles.stats}><div><small>Agents</small><strong>18</strong></div><div><small>Submitted</small><strong>06</strong></div><div><small>Completed</small><strong>12</strong></div></div><div className={styles.chartBox}><div><strong>Transaction activity</strong><small>Sample months</small></div><div className={styles.chart} aria-hidden="true">{[36,59,45,68,56,86,66,96,83,100,76,91].map((bar,index)=><i key={index} style={{height:bar+'%',animationDelay:index*70+'ms'}}/>)}</div></div></div>
      </div>
    </div>
    <div className={styles.floatCard}><span className={styles.floatIcon}><LockKeyhole size={22}/></span><div><b>Private agent workspace</b><small>Brokerage records stay separate</small></div></div>
  </>;
}
const scenes = {crm:CrmScene,transactions:TransactionScene,signvolt:SignScene,marketing:MarketingScene,brokerage:BrokerageScene} as const;
function ProductScene({slug}: {slug: TechnologySlug}) {
  const Scene = scenes[slug];
  return <figure className={styles.sceneFrame} data-rv-motion="stage">
    <div className={styles.scene} data-scene={slug}>
      <div className={styles.sceneGlow}/><div className={styles.sceneGrid}/>
      <div className={styles.sceneObjects}><Scene/></div>
      <figcaption>Illustrative product preview</figcaption>
    </div>
  </figure>;
}

export function HomepageShowcase() {
  const [active, setActive] = useState<TechnologySlug>('crm');
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const sections = Array.from(root.querySelectorAll<HTMLElement>('[data-product-section]'));
    let raf = 0;
    function sync() {
      raf=0;
      const middle=window.innerHeight*.48;
      const closest=sections.reduce<HTMLElement|null>((best,section)=>{
        if (!best) return section;
        const a=section.getBoundingClientRect(), b=best.getBoundingClientRect();
        return Math.abs(a.top+a.height/2-middle)<Math.abs(b.top+b.height/2-middle)?section:best;
      },null);
      if (closest) setActive(closest.dataset.productSection as TechnologySlug);
    }
    const schedule=()=>{if(!raf)raf=requestAnimationFrame(sync);};
    schedule();
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    return ()=>{window.removeEventListener('scroll',schedule);window.removeEventListener('resize',schedule);if(raf)cancelAnimationFrame(raf);};
  },[]);
  return <section className={styles.showcase} id="platform" ref={ref}>
    <div className={styles.intro}><span>THE REALVOLT PLATFORM</span><h2>One workspace.<br/>Every part of your business.</h2><p>Explore the connected tools that give agents and brokerages room to do their best work.</p><ArrowDown size={20} aria-hidden="true"/></div>
    <div className={styles.productNavWrap}><nav className={styles.productNav} aria-label="Explore technologies">{technologyProducts.map(product=>{const Icon=icons[product.slug];return <a key={product.slug} href={'#'+product.slug} aria-current={active===product.slug?'location':undefined}><Icon size={17}/><span>{product.name}</span></a>;})}</nav></div>
    {technologyProducts.map((product,i)=>{const Icon=icons[product.slug];return <article className={styles.productSection} data-product-section={product.slug} data-tone={i%2===1?'soft':i===4?'dark':'white'} id={product.slug} key={product.slug}>
      <div className={styles.productLayout} data-reverse={i%2===1}>
        <div className={styles.productCopy}><span className={styles.productLabel}><Icon size={18}/>{product.name}</span><h2>{product.heading}</h2><p>{product.description}</p><ul>{product.benefits.map(item=><li key={item}><Check size={16}/>{item}</li>)}</ul><a className={styles.learnLink} href={'/technology/'+product.slug+'/'}>Explore {product.name}<ArrowUpRight size={19}/></a></div>
        <ProductScene slug={product.slug}/>
      </div>
    </article>;})}
  </section>;
}

export function TechnologyDetail({product}: {product: TechnologyProduct}) {
  const [open,setOpen]=useState(false);
  const related=technologyProducts.filter(p=>p.slug!==product.slug);
  const Icon=icons[product.slug];
  return <div className={styles.detailSite} data-rv-scroll-root>
    <ScrollMotion/>
    <header className={styles.detailHeader}><div className={styles.detailNav}><a href="/" aria-label="RealVolt homepage"><RealVoltLogo/></a><nav className={styles.detailDesktopNav} aria-label="Platform navigation"><a href="/#platform">Platform</a><a href="/#solutions">Solutions</a><a href="/#pricing">Plans</a></nav><div className={styles.detailDesktopNav}><a href="/login/">Log in</a><a className={styles.detailAction} href={'/register/?plan='+product.plan}>Get started <ArrowUpRight size={16}/></a></div><button className={styles.detailMenu} type="button" aria-expanded={open} aria-label="Toggle menu" onClick={()=>setOpen(value=>!value)}>{open?<X/>:<Menu/>}</button></div>{open&&<nav className={styles.detailMobileNav} aria-label="Mobile navigation"><a href="/#platform">Platform</a><a href="/#solutions">Solutions</a><a href="/#pricing">Plans</a><a href="/login/">Log in</a><a href={'/register/?plan='+product.plan}>Get started</a></nav>}<div className={styles.progress} data-rv-page-progress/></header>
    <main className={styles.detailMain}><section className={styles.detailHero}><div className={styles.detailCopy}><a className={styles.backLink} href={'/#'+product.slug}><ArrowLeft size={16}/> Back to platform</a><span className={styles.productLabel}><Icon size={18}/>{product.name}</span><h1>{product.heading}</h1><p>{product.description}</p><a className={styles.detailAction} href={'/register/?plan='+product.plan}>Get started <ArrowRight size={18}/></a></div><ProductScene slug={product.slug}/></section>
    <section className={styles.detailBenefits}><h2>{product.eyebrow}</h2><p>{product.detail}</p><div>{product.benefits.map(item=><article key={item}><CheckCircle2 size={23}/><h3>{item}</h3></article>)}</div></section>
    <section className={styles.detailRelated}><h2>Explore the connected platform.</h2><div>{related.map(p=>{const ProductIcon=icons[p.slug];return <a key={p.slug} href={'/technology/'+p.slug+'/'}><ProductIcon size={23}/><span>{p.name}</span><ChevronRight size={18}/></a>;})}</div></section></main>
    <footer className={styles.detailFooter}><a href="/"><RealVoltLogo onDark size="small"/></a><a href="/#pricing">View plans</a><a href="/login/">Log in</a></footer>
  </div>;
}
