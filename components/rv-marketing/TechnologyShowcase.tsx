'use client';

import {useEffect, useRef, useState, type CSSProperties} from 'react';
import {ArrowLeft, ArrowRight, ArrowUpRight, Building2, CheckCircle2, ChevronRight, FileCheck2, Home, Menu, Pause, PenLine, Play, Users, X} from 'lucide-react';
import RealVoltLogo from '@/components/rv-brand/RealVoltLogo';
import {technologyProducts, type TechnologyProduct, type TechnologySlug} from './technology-content';
import styles from './TechnologyShowcase.module.css';

const icons = {crm:Users, transactions:FileCheck2, signvolt:PenLine, marketing:Home, brokerage:Building2} as const;
/** Native scrolling; never intercept wheel/touch or change the scroll position. */
export function ScrollMotion() {
  useEffect(() => {
    const scrollRoot = document.querySelector<HTMLElement>('[data-rv-scroll-root]');
    if (!scrollRoot) return;
    const root: HTMLElement = scrollRoot;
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
        const isDevice = element.dataset.rvMotion === 'stage' || element.dataset.rvMotion === 'hero';
        const target = viewport * (isDevice ? .65 : .52);
        const travel = Math.max(-1, Math.min(1, (centre - target) / (viewport * .67)));
        const distance = Math.min(1, Math.abs(centre - target) / (viewport * .72));
        const focus = 1 - distance;
        const eased = focus * focus * (3 - 2 * focus);
        const shift = Math.max(-28, Math.min(28, (viewport * .52 - centre) * .052));
        element.dataset.rvActive = String(bounds.bottom > 0 && bounds.top < viewport);
        // Start each chapter's entrance only when enough of its stage is in view.
        // Reset after it leaves so scrolling back replays the same cinematic entrance.
        if (element.dataset.rvMotion === 'stage') {
          const visibleHeight = Math.max(0,Math.min(bounds.bottom,viewport)-Math.max(bounds.top,0));
          if (visibleHeight >= Math.min(bounds.height*.28,viewport*.25)) element.dataset.rvEntered = 'true';
          else if (bounds.bottom <= 0 || bounds.top >= viewport || !element.hasAttribute('data-rv-entered')) element.dataset.rvEntered = 'false';
        }
        element.style.setProperty('--rv-scale', preference.matches ? '1' : (0.84 + eased * .19).toFixed(3));
        element.style.setProperty('--rv-shift', preference.matches ? '0px' : shift.toFixed(1) + 'px');
        element.style.setProperty('--rv-focus', preference.matches ? '1' : eased.toFixed(3));
        if (isDevice) {
          const direction = element.dataset.rvMotion === 'hero' ? 1 : Number(element.dataset.rvDirection || '1');
          element.style.setProperty('--rv-device-scale', preference.matches ? '1' : (element.dataset.rvMotion === 'hero' ? (.78 + eased * .22) : (.72 + eased * .34)).toFixed(3));
          element.style.setProperty('--rv-yaw', preference.matches ? '0deg' : (travel * direction * 32).toFixed(2) + 'deg');
          element.style.setProperty('--rv-pitch', preference.matches ? '0deg' : (travel * 12).toFixed(2) + 'deg');
          element.style.setProperty('--rv-drift', preference.matches ? '0px' : (travel * direction * 68).toFixed(1) + 'px');
          element.style.setProperty('--rv-lift', preference.matches ? '0px' : (travel * -26).toFixed(1) + 'px');
        }
      }
      root.toggleAttribute('data-rv-scrolled', window.scrollY > 12);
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

// Product illustrations are local. The hero alone combines three independent device frames.
type SceneSlug = TechnologySlug | 'hero';
type DeviceKind = 'laptop' | 'phone' | 'tablet';

// Match each workflow to a device on the public homepage. The technology detail
// pages retain their existing laptop previews.
const homepageDevices: Record<TechnologySlug,DeviceKind> = {
  crm: 'laptop',
  transactions: 'phone',
  signvolt: 'tablet',
  marketing: 'phone',
  brokerage: 'laptop',
};
const visualDescriptions: Record<SceneSlug,string> = {
  hero: 'Illustrative RealVolt CRM lead pipeline and follow-up demo.',
  crm: 'Illustrative RealVolt CRM desktop with animated lead pipeline and follow-up reminders.',
  transactions: 'Illustrative RealVolt transaction desktop showing a property, deal milestones and documents.',
  signvolt: 'Illustrative SignVolt desktop showing an agreement and signing progress.',
  marketing: 'Illustrative RealVolt marketing desktop showing a property listing post and content tools.',
  brokerage: 'Illustrative RealVolt brokerage desktop showing transaction activity and office operations.',
};
// Keep the complete photographed laptop intact, including its keyboard,
// trackpad, natural bezel, and metal reflections. Each polygon follows the
// original local artwork's outer silhouette (1672 × 941 source pixels).
// This isolates the hardware without recreating it from geometric CSS parts.
const laptopSilhouettes: Record<SceneSlug, readonly (readonly [number,number])[]> = {
  hero: [[290,100],[291,77],[307,61],[329,55],[1344,55],[1366,63],[1380,79],[1385,104],[1395,721],[1391,736],[1496,829],[1499,840],[1496,850],[1484,858],[1450,863],[220,863],[190,859],[178,852],[177,838],[181,828],[282,737],[282,719]],
  crm: [[273,83],[276,65],[290,49],[311,44],[1361,44],[1382,51],[1395,65],[1400,85],[1412,753],[1407,774],[1511,861],[1517,873],[1516,883],[1503,893],[1468,899],[205,899],[170,893],[157,884],[157,869],[165,858],[266,775],[264,755]],
  transactions: [[252,76],[254,54],[266,39],[289,30],[1384,30],[1401,37],[1412,52],[1418,72],[1426,747],[1421,770],[1516,863],[1524,876],[1521,887],[1509,896],[1478,901],[202,901],[170,897],[154,888],[153,874],[160,862],[252,772],[248,750]],
  signvolt: [[283,76],[287,57],[300,44],[321,39],[1360,39],[1377,45],[1389,58],[1395,78],[1407,742],[1401,762],[1504,859],[1512,872],[1509,882],[1496,890],[1465,897],[211,897],[180,893],[164,884],[164,868],[171,857],[276,764],[272,744]],
  marketing: [[275,88],[278,67],[292,51],[313,46],[1360,46],[1380,54],[1392,69],[1397,88],[1407,762],[1402,784],[1489,849],[1495,860],[1492,875],[1482,884],[1453,891],[220,891],[191,886],[176,875],[175,859],[182,850],[269,785],[267,760]],
  brokerage: [[246,90],[249,71],[262,56],[282,49],[1387,49],[1404,56],[1418,72],[1423,91],[1430,750],[1427,772],[1512,846],[1521,859],[1520,873],[1509,882],[1478,890],[197,890],[168,884],[154,875],[153,859],[160,848],[242,773],[240,750]],
};
// Map the replacement content to the actual glass in each photograph. The
// original keyboard, metal chassis, bezels and photo silhouettes stay intact.
const laptopGlass = {
  hero: {bounds:[296,80,1084,628], polygon:[[303,80],[1362,80],[1370,87],[1380,708],[296,708],[302,88]]},
  crm: {bounds:[284,76,1106,664], polygon:[[290,76],[1379,76],[1384,83],[1390,740],[284,740],[289,82]]},
  brokerage: {bounds:[260,86,1150,647], polygon:[[266,86],[1400,86],[1406,93],[1410,733],[260,733],[264,94]]},
} as const;

/** Only play the local demo while it is visible. Respect user pause choices,
 * reduced-motion settings and background tabs; the still poster is always available. */
function ProductMotion({slug,paused}: {slug:TechnologySlug;paused:boolean}) {
  const ref=useRef<HTMLVideoElement>(null);
  useEffect(()=>{
    const video=ref.current;
    if(!video)return;
    const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible=false;
    const sync=()=>{
      if(visible&&!paused&&!preference.matches&&!document.hidden){
        video.muted=true;
        void video.play().catch(()=>{/* Poster remains visible when autoplay is unavailable. */});
      }else video.pause();
    };
    const observer=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
      visible=entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>.15);
      sync();
    },{threshold:[0,.15,.4]});
    if(observer)observer.observe(video);else{visible=true;sync();}
    preference.addEventListener('change',sync);
    document.addEventListener('visibilitychange',sync);
    return ()=>{observer?.disconnect();preference.removeEventListener('change',sync);document.removeEventListener('visibilitychange',sync);video.pause();};
  },[slug,paused]);
  return <video ref={ref} className={styles.laptopVideo} data-demo-module={slug} src={'/realvolt-'+slug+'-motion.mp4'} poster={'/realvolt-'+slug+'-poster.webp'} muted loop playsInline preload="none" aria-hidden="true"/>;
}
function LaptopDevice({slug, priority=false, paused=false}: {slug: SceneSlug; priority?: boolean; paused?:boolean}) {
  const outline = 'polygon('+laptopSilhouettes[slug].map(([x,y])=>
    (x/1672*100).toFixed(3)+'% '+(y/941*100).toFixed(3)+'%'
  ).join(', ')+')';
  const photoStyle = {'--laptop-outline':outline} as CSSProperties;
  const glass=slug==='hero'||slug==='crm'||slug==='brokerage'?laptopGlass[slug]:null;
  const movie=slug==='hero'?'crm':slug==='crm'||slug==='brokerage'?slug:null;
  const glassStyle=glass?{
    '--glass-outline':'polygon('+glass.polygon.map(([x,y])=>(x/1672*100).toFixed(3)+'% '+(y/941*100).toFixed(3)+'%').join(', ')+')',
    '--glass-left':(glass.bounds[0]/1672*100)+'%',
    '--glass-top':(glass.bounds[1]/941*100)+'%',
    '--glass-width':(glass.bounds[2]/1672*100)+'%',
    '--glass-height':(glass.bounds[3]/941*100)+'%',
  } as CSSProperties:undefined;
  return <div className={styles.deviceIntro} data-device-kind="laptop" style={photoStyle}>
    <div className={styles.device}>
      <div className={styles.photoLaptop}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.laptopPhotograph} src={'/realvolt-showcase-'+slug+'.webp'} width={1672} height={941} alt={visualDescriptions[slug]} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':undefined} decoding="async"/>
        {glass&&<div className={styles.laptopScreenPlane} style={glassStyle} aria-hidden="true">
          <div className={styles.laptopGlass} data-screen={movie||'crm'}>
            {movie&&<ProductMotion slug={movie} paused={paused}/>}
          </div>
        </div>}
      </div>
    </div>
  </div>;
}

// Purpose-built compact layouts, not squeezed desktop screenshots. Sample data
// matches the illustrative marketing artwork and is not a live account.
function CompactScreen({slug, kind}: {slug: SceneSlug; kind: 'phone'|'tablet'}) {
  const isSigning = slug==='signvolt';
  const isMarketing = slug==='marketing';
  const isDashboard = slug==='hero';
  const title = isSigning ? 'Review & sign' : isMarketing ? 'Social Studio' : isDashboard ? 'Lead pipeline' : 'Transactions';
  return <div className={styles.compactScreen} data-screen-kind={kind} data-dashboard={isDashboard} aria-hidden="true">
    <div className={styles.compactStatus}><span>9:41</span><span>••• ▰</span></div>
    <div className={styles.compactHeader}><span className={styles.compactBrand}><span>ϟ</span> {isSigning?'SignVolt':'RealVolt'}</span><span className={styles.compactAvatar}>R</span></div>
    <div className={styles.compactBody}>
      <div className={styles.compactHeading}><strong>{title}</strong><span>{isSigning?'Agreement awaiting signature':isMarketing?'Create and share your listings':isDashboard?'Your workspace':'Keep every deal moving'}</span></div>
      {isSigning ? <><div className={styles.compactDocument}>
        <span className={styles.compactDocTop}>REALVOLT &nbsp; / &nbsp; SIGNVOLT</span><strong>Purchase agreement</strong><span>Rivermere Estate</span>
        <div className={styles.compactDocLines}>{[100,90,96,72,86].map((width,i)=><i key={i} style={{width:width+'%'}}/>)}</div>
        <div className={styles.compactSignBox}><em>J. Morgan</em><small>Signature</small></div>
        </div><div className={styles.compactRow}><span>✓ &nbsp; Prepared</span><span>1 of 2 signed</span></div><div className={styles.compactButton}>Review document →</div></>
      : isMarketing ? <><div className={styles.compactCard}><div className={styles.compactRow}><strong>Listing social post</strong><span>•••</span></div><div className={styles.compactPhoto} data-photo="marketing"/><strong>Just listed</strong><span>4 beds · 3.5 baths</span><div className={styles.compactRow}><span>♥ &nbsp; ◇ &nbsp; ↗</span><span>Draft</span></div></div><div className={styles.compactButton}>Create content ＋</div></>
      : isDashboard ? <>
        <div className={styles.compactStats}><div><span>New leads</span><strong>12</strong></div><div><span>Follow-ups</span><strong>8</strong></div></div>
        <div className={styles.compactPipeline}>
          <div className={styles.compactLane}><strong><i/>New</strong><div><b>A</b><span><strong>Amelia K.</strong><small>Buyer inquiry</small></span></div><div><b>J</b><span><strong>Jordan P.</strong><small>Follow-up</small></span></div></div>
          <div className={styles.compactLane}><strong><i/>Contacted</strong><div><b>M</b><span><strong>Morgan L.</strong><small>Buyer inquiry</small></span></div></div>
          <div className={styles.compactLane}><strong><i/>Showing</strong><div><b>A</b><span><strong>Alex M.</strong><small>Buyer inquiry</small></span></div></div>
        </div>
      </> : <><div className={styles.compactStats}><div><span>Active listings</span><strong>28</strong></div><div><span>Transactions</span><strong>12</strong></div></div>
        <div className={styles.compactCard}><div className={styles.compactPhoto} data-photo="hero"/><strong>Rivermere Estate</strong><span>Accepted offer</span></div>
        <div className={styles.compactMilestones}><strong>Next steps</strong><span>✓ &nbsp; Offer accepted</span><span>◉ &nbsp; Documents requested</span><span>○ &nbsp; Completion</span></div>
      </>}
    </div>
    <div className={styles.compactDock}><span>⌂</span><span>▤</span><span>◈</span><span>○</span></div>
  </div>;
}

function CompactDevice({slug, kind, paused=false}: {slug: SceneSlug; kind: 'phone'|'tablet';paused?:boolean}) {
  const name=kind==='phone'?'Phone':'Tablet';
  const movie=slug==='transactions'||slug==='signvolt'||slug==='marketing'?slug:null;
  return <div className={styles.compactIntro} data-device-kind={kind}>
    <div className={styles.compactDevice} data-kind={kind} role="img" aria-label={name+' illustrative '+(slug==='hero'?'RealVolt CRM pipeline':slug==='signvolt'?'SignVolt signing':slug==='marketing'?'Social Studio':'transaction')+' preview'}>
      <div className={styles.compactCamera}/><CompactScreen slug={slug} kind={kind}/>{movie&&<div className={styles.compactVideoPlane}><ProductMotion slug={movie} paused={paused}/></div>}<div className={styles.compactHome}/>
    </div>
  </div>;
}

export function ProductScene({slug, priority=false, direction=1, device='laptop'}: {slug: SceneSlug; priority?: boolean; direction?: number; device?: DeviceKind}) {
  const hero=slug==='hero';
  const [demoPaused,setDemoPaused]=useState(false);
  const hasMotionDemo=hero||slug==='crm'||slug==='brokerage'||device!=='laptop';
  return <figure className={styles.sceneFrame} data-rv-motion={hero?'hero':'stage'} data-rv-direction={direction}>
    <div className={styles.scene} data-hero={hero} data-device={hero?'ensemble':device}>
      {hero ? <div className={styles.heroCluster}>
        <CompactDevice slug="hero" kind="tablet"/>
        <LaptopDevice slug="hero" priority={priority} paused={demoPaused}/>
        <CompactDevice slug="hero" kind="phone"/>
      </div> : device==='laptop' ? <LaptopDevice slug={slug} priority={priority} paused={demoPaused}/> : <CompactDevice slug={slug} kind={device} paused={demoPaused}/>}
      {hasMotionDemo&&<button type="button" className={styles.demoControl} onClick={()=>setDemoPaused(value=>!value)} aria-label={demoPaused?'Play product demo':'Pause product demo'}>{demoPaused?<Play size={13}/>:<Pause size={13}/>}<span>{demoPaused?'Play demo':'Pause demo'}</span></button>}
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
  return <section className={styles.showcase} id="platform" ref={ref} aria-label="Explore the RealVolt platform">
    <div className={styles.productNavWrap}><nav className={styles.productNav} aria-label="Explore technologies">{technologyProducts.map(product=>{const Icon=icons[product.slug];return <a key={product.slug} href={'#'+product.slug} aria-current={active===product.slug?'location':undefined}><Icon size={17}/><span>{product.name}</span></a>;})}</nav></div>
    {technologyProducts.map((product,i)=>{const Icon=icons[product.slug];return <article className={styles.productSection} data-product-section={product.slug} data-tone={i%2===1?'soft':'white'} id={product.slug} key={product.slug}>
      <div className={styles.productLayout}>
        <div className={styles.productCopy}><span className={styles.productLabel}><Icon size={18}/>{product.name}</span><h2>{product.heading}</h2><p>{product.description}</p><a className={styles.learnLink} href={'/technology/'+product.slug+'/'}>Explore {product.name}<ArrowUpRight size={19}/></a></div>
        <ProductScene slug={product.slug} device={homepageDevices[product.slug]} direction={i%2===0?1:-1}/>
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
    <main className={styles.detailMain}><section className={styles.detailHero}><div className={styles.detailCopy}><a className={styles.backLink} href={'/#'+product.slug}><ArrowLeft size={16}/> Back to platform</a><span className={styles.productLabel}><Icon size={18}/>{product.name}</span><h1>{product.heading}</h1><p>{product.description}</p><a className={styles.detailAction} href={'/register/?plan='+product.plan}>Get started <ArrowRight size={18}/></a></div><ProductScene slug={product.slug} priority/></section>
    <section className={styles.detailBenefits}><h2>{product.eyebrow}</h2><p>{product.detail}</p><div>{product.benefits.map(item=><article key={item}><CheckCircle2 size={23}/><h3>{item}</h3></article>)}</div></section>
    <section className={styles.detailRelated}><h2>Explore the connected platform.</h2><div>{related.map(p=>{const ProductIcon=icons[p.slug];return <a key={p.slug} href={'/technology/'+p.slug+'/'}><ProductIcon size={23}/><span>{p.name}</span><ChevronRight size={18}/></a>;})}</div></section></main>
    <footer className={styles.detailFooter}><a href="/"><RealVoltLogo onDark size="small"/></a><a href="/#pricing">View plans</a><a href="/login/">Log in</a></footer>
  </div>;
}
