import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectAuth, workspacePath } from '../auth/store.js';
import { authCopy } from '../auth/copy.js';
import { m, AnimatePresence, useMotionValue, useScroll, useSpring, useTransform } from 'motion/react';
import {
  ArrowDown, ArrowLeft, ArrowRight, BarChart3, Check, ChevronDown, CircleCheck,
  Globe2, Languages, Menu as MenuIcon, Palette, Plus, QrCode, RotateCcw, ScanLine, Smartphone,
  Utensils, X, Zap,
} from 'lucide-react';
import { useAnimation, curves } from '../design-system/motion.jsx';
import { useLocale } from '../design-system/locale.jsx';
import { languages } from '../design-system/messages.js';
import { Dialog } from '../design-system/primitives.jsx';
import { landingCopy } from './copy.js';
import { fetchPlans, money, SAMPLE_PLANS } from './plans.js';
import './landing.css';

const featureIcons = [Palette, Zap, Languages, BarChart3];
const stepIcons = [Utensils, Palette, QrCode];

const useCopy = () => {
  const locale = useLocale();
  return { ...locale, copy: landingCopy[locale.locale] };
};

function Brand({ light = false }) {
  return <a className={`brand land-brand ${light ? 'land-brand-light' : ''}`} href="#top">
    <span className="brand-mark" aria-hidden><ScanLine size={23} strokeWidth={2.2}/><span /></span>
    <span dir="ltr" className="brand-name">QR<span>Menu</span><span className="brand-dot">.</span></span>
  </a>;
}

function MotionLink({ href, children, secondary = false, className = '', arrow = true, ...props }) {
  const { direction } = useCopy();
  const { press } = useAnimation();
  const Arrow = direction === 'rtl' ? ArrowLeft : ArrowRight;
  return <m.a href={href} className={`land-cta ${secondary ? 'land-cta-secondary' : 'land-cta-primary'} ${className}`} {...press} {...props}>
    <span>{children}</span>{arrow && <Arrow size={19} strokeWidth={2} aria-hidden/>}
  </m.a>;
}

function Header() {
  const { copy: c, locale, setLocale } = useCopy();
  const { reduced } = useAnimation();
  const auth = useSelector(selectAuth);
  const a = authCopy[locale];
  const signedIn = auth.phase === "authenticated";
  const [open, setOpen] = useState(false);
  const navId = useId();
  const toggleRef = useRef(null);
  const links = [[c.navFeatures,'#features'],[c.navDemo,'#demo'],[c.navPlans,'#plans'],[c.navFaq,'#faq']];
  useEffect(() => {
    if (!open) return;
    const keydown = (event) => {
      if (event.key === 'Escape') { setOpen(false); toggleRef.current?.focus(); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [open]);
  return <header className="land-header">
    <div className="land-shell land-header-inner">
      <Brand/>
      <nav className="land-desktop-nav" aria-label={c.openMenu}>
        {links.map(([title, href]) => <a key={href} href={href}>{title}</a>)}
      </nav>
      <div className="land-header-actions">
        <div className="language-control land-language">
          <Globe2 size={17} aria-hidden/>
          <select id="landing-language" aria-label={c.language} value={locale} onChange={(e) => { setLocale(e.target.value); setOpen(false); }}>
            {languages.map(({value,label}) => <option key={value} value={value}>{label}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden className="select-chevron"/>
        </div>
        {signedIn ? <Link to={workspacePath(auth.user.role)} className="land-cta land-cta-primary landing-auth-cta">{a.workspace}</Link> : <>
          <Link to="/login" className="landing-auth-link">{a.login}</Link>
          <Link to="/register" className="land-cta land-cta-primary landing-auth-cta">{a.register}</Link>
        </>}
        <button type="button" className="land-nav-toggle icon-button" aria-expanded={open} aria-controls={navId}
          aria-label={open ? c.closeMenu : c.openMenu} onClick={() => setOpen((value) => !value)} ref={toggleRef}>
          {open ? <X size={23} aria-hidden/> : <MenuIcon size={23} aria-hidden/>}
        </button>
      </div>
    </div>
    <div id={navId} className="land-mobile-nav-wrap">
      <AnimatePresence initial={false}>
        {open && <m.nav className="land-mobile-nav land-shell" aria-label={c.openMenu}
          initial={reduced ? false : { opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: reduced ? 1 : 0 }} transition={{ duration: reduced ? 0 : 0.22 }}>
          {links.map(([title,href]) => <a key={href} href={href} onClick={() => setOpen(false)}>{title}<ArrowDown size={15} aria-hidden/></a>)}
          {signedIn ? <Link className="land-mobile-auth" to={workspacePath(auth.user.role)} onClick={()=>setOpen(false)}>{a.workspace}</Link> : <>
            <Link to="/login" onClick={()=>setOpen(false)}>{a.login}</Link>
            <Link className="land-mobile-auth" to="/register" onClick={()=>setOpen(false)}>{a.register}</Link>
          </>}
        </m.nav>}
      </AnimatePresence>
    </div>
  </header>;
}

function Entrance({ children, delay = 0, className = '' }) {
  const { reduced } = useAnimation();
  return <m.div className={className}
    initial={reduced ? false : { opacity: 0, y: 30 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, amount: 0.13 }}
    transition={{ duration: reduced ? 0 : 0.72, delay: reduced ? 0 : delay, ease: curves.standard }}>
    {children}
  </m.div>;
}

function HeroVisual({ sequence }) {
  const { copy: c } = useCopy();
  const { reduced } = useAnimation();
  const stage = useRef(null);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rotateX = useSpring(rawX, { stiffness: 120, damping: 22 });
  const rotateY = useSpring(rawY, { stiffness: 120, damping: 22 });
  const reset = () => { rawX.set(0); rawY.set(0); };
  useEffect(() => { if (reduced) { rawX.set(0); rawY.set(0); } }, [reduced, rawX, rawY]);
  const move = (event) => {
    if (reduced || event.pointerType !== 'mouse' || !stage.current) return;
    const rect = stage.current.getBoundingClientRect();
    rawX.set(((event.clientY - rect.top) / rect.height - .5) * -8);
    rawY.set(((event.clientX - rect.left) / rect.width - .5) * 8);
  };
  const entrance = (delay, y = 45, scale = 0.93) => ({
    initial: reduced ? false : { opacity: 0, y, scale },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: { duration: reduced ? 0 : 0.96, delay: reduced ? 0 : delay, ease: curves.standard },
  });
  return <div className="hero-visual-wrap" ref={stage} onPointerMove={move} onPointerLeave={reset}>
    <m.div className="hero-visual" key={sequence}
      style={reduced ? undefined : { rotateX, rotateY, transformPerspective: 1200 }}>
      <div className="hero-photo">
        <m.img src="/images/menu-hero.webp" width="1200" height="900" alt={c.heroPhotoAlt} fetchPriority="high"
          initial={reduced ? false : { opacity: 0, scale: 1.15 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reduced ? 0 : 1.3, ease: curves.standard }}/>
        <span className="photo-shade"/>
      </div>
      <m.div className="hero-photo-caption" {...entrance(.42,16,1)}>
        <span className="photo-caption-rule"/><span>{c.restaurantLabel}</span>
      </m.div>
      <m.div className="hero-phone" {...entrance(.26,70,.92)}>
        <div className="hero-phone-screen">
          <div className="phone-notch" aria-hidden/>
          <div className="phone-title"><span dir="ltr">Olive &amp; Co.</span><span className="phone-dot"/></div>
          <p className="phone-kitchen">{c.restaurantLabel}</p>
          <div className="phone-photo"><img src="/images/menu-preview.webp" width="560" height="420" alt="" /></div>
          <div className="phone-menu-copy">
            <span className="phone-eyebrow">{c.featured}</span>
            <strong>{c.phoneItem}</strong>
            <small>{c.phoneItemDescription}</small>
            <b dir="ltr">{c.phonePrice}</b>
          </div>
          <div className="phone-bottom"><span className="phone-selected"><Utensils size={13} aria-hidden/>{c.sampleMenu}</span><span><Globe2 size={15} aria-hidden/></span></div>
        </div>
      </m.div>
      <m.div className="hero-qr-card" {...entrance(.63,30,.77)}>
        <div className="hero-qr-icon"><QrCode size={40} strokeWidth={1.6} aria-hidden/><span className="qr-scanner" aria-hidden/></div>
        <div><strong>{c.qrLabel}</strong><small>{c.sampleMenu}</small></div>
      </m.div>
      <m.div className="hero-update-card" {...entrance(.95,20,.9)}>
        <span className="hero-update-icon"><CircleCheck size={21} aria-hidden/></span>
        <span><strong>{c.updated}</strong><small>{c.updateDetail}</small></span>
      </m.div>
    </m.div>
  </div>;
}

function Hero() {
  const { copy: c } = useCopy();
  const { reduced } = useAnimation();
  const [sequence, setSequence] = useState(0);
  const intro = (delay) => ({
    initial: reduced ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: reduced ? 0 : .78, delay: reduced ? 0 : delay, ease: curves.standard },
  });
  return <section className="land-hero land-shell">
    <div className="hero-content">
      <m.p key={`eyebrow-${sequence}`} className="land-eyebrow" {...intro(.04)}><span/>{c.heroTag}</m.p>
      <h1 className="land-h1" key={sequence}>
        {[c.heroLine1,c.heroLine2].map((line,i) => <span key={i} className={`hero-line ${i ? 'hero-line-accent' : ''}`}>
          <m.span initial={reduced ? false : { y: '112%', opacity: .6 }} animate={{ y: '0%', opacity: 1 }}
            transition={{ duration: reduced ? 0 : .9, delay: reduced ? 0 : .09 + i*.14, ease: curves.standard }}>{line}</m.span>
        </span>)}
      </h1>
      <m.p key={`lead-${sequence}`} className="hero-lead" {...intro(.36)}>{c.heroDescription}</m.p>
      <m.div key={`cta-${sequence}`} className="hero-cta-row" {...intro(.49)}>
        <MotionLink href="#demo">{c.explore}</MotionLink>
        <MotionLink href="#plans" secondary>{c.plans}</MotionLink>
      </m.div>
      <m.div className="hero-replay" {...intro(.6)}>
        <button type="button" onClick={() => setSequence((n) => n + 1)} disabled={reduced}><RotateCcw size={15} aria-hidden/>{c.replay}</button>
      </m.div>
    </div>
    <HeroVisual sequence={sequence}/>
    <div className="hero-benefits">
      {[[Zap,c.instant],[Smartphone,c.noApp],[Languages,c.multilingual]].map(([Icon,title],i) => <m.div key={i} {...intro(.68+i*.11)}><Icon size={19} aria-hidden/><span>{title}</span></m.div>)}
    </div>
  </section>;
}

function Features() {
  const { copy: c } = useCopy();
  const { press } = useAnimation();
  return <section className="land-section land-shell land-features" id="features">
    <Entrance><div className="section-intro"><h2>{c.featureTitle}</h2><p>{c.featureIntro}</p></div></Entrance>
    <div className="feature-grid">
      {c.features.map(([title,description],i) => {
        const Icon=featureIcons[i];
        return <Entrance key={i} delay={i*.08}>
          <m.article className="feature-card" whileHover={press.whileHover} transition={press.transition}>
            <span className="feature-icon"><Icon size={26} strokeWidth={1.7} aria-hidden/></span>
            <h3>{title}</h3><p>{description}</p>
          </m.article>
        </Entrance>;
      })}
    </div>
  </section>;
}

function Demo() {
  const { copy: c, locale } = useCopy();
  const { reduced, press } = useAnimation();
  const [category,setCategory] = useState(0);
  const [dish,setDish] = useState(null);
  const detail = dish ? c.dishes[dish.category][dish.index] : null;
  return <section className="land-demo land-section" id="demo">
    <div className="land-shell demo-grid">
      <Entrance className="demo-intro">
        <p className="land-eyebrow land-eyebrow-light"><span/>{c.demoTag}</p>
        <h2>{c.demoTitle}</h2><p>{c.demoDescription}</p>
        <p className="demo-note"><CircleCheck size={17} aria-hidden/>{c.demoNote}</p>
      </Entrance>
      <Entrance delay={.13} className="demo-panel-wrap">
        <div className="demo-panel" aria-label={c.demoMenu}>
          <div className="demo-banner"><img src="/images/menu-hero.webp" width="1200" height="900" loading="lazy" alt={c.heroPhotoAlt}/><div className="demo-banner-copy"><strong dir="ltr">{c.restaurant}</strong><span>{c.restaurantLabel}</span></div></div>
          <div className="demo-panel-body">
            <div className="demo-tabs" aria-label={c.menuTabs} role="group">
              {c.categories.map((name,i) => <m.button type="button" key={i} aria-pressed={category===i}
                className={category===i?'demo-tab active':'demo-tab'} onClick={()=>setCategory(i)} {...press}>{name}</m.button>)}
            </div>
            <div className="demo-items" aria-live="polite">
              <AnimatePresence mode="wait" initial={false}>
                <m.div key={category} initial={reduced?false:{opacity:0,y:10}} animate={{opacity:1,y:0}}
                  exit={{opacity:reduced?1:0,y:reduced?0:-6}} transition={{duration:reduced?0:.24,ease:curves.standard}}>
                  {c.dishes[category].map((item,i) => <m.button type="button" key={i} className="dish-card"
                    onClick={()=>setDish({category,index:i})} {...press}>
                    {category===0&&i===0 ? <img src="/images/menu-preview.webp" width="560" height="420" alt="" loading="lazy"/> :
                      <span className="dish-icon"><Utensils size={24} strokeWidth={1.5} aria-hidden/></span>}
                    <span className="dish-text"><strong>{item.name}</strong><small>{item.description}</small><b>{money(item.price*100,locale)}</b></span>
                    <span className="dish-more"><Plus size={19} aria-hidden/></span><span className="sr-only">{c.itemDetails}</span>
                  </m.button>)}
                </m.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </Entrance>
    </div>
    <Dialog open={Boolean(detail)} title={detail?.name??c.itemDetails} onClose={()=>setDish(null)} confirmLabel={c.close}>{detail?.details}</Dialog>
  </section>;
}

function Workflow() {
  const { copy: c } = useCopy();
  return <section className="land-section land-shell" id="how-it-works">
    <Entrance><div className="section-intro"><h2>{c.workflowTitle}</h2><p>{c.workflowIntro}</p></div></Entrance>
    <ol className="workflow-grid">
      {c.steps.map(([title,description],i) => {
        const Icon=stepIcons[i];
        return <li key={i}><Entrance delay={i*.12}>
          <div className="workflow-visual"><span className="workflow-number">{'0'+(i+1)}</span><Icon size={34} strokeWidth={1.5} aria-hidden/></div>
          <h3>{title}</h3><p>{description}</p>
        </Entrance></li>;
      })}
    </ol>
  </section>;
}

function Pricing() {
  const { copy: c, locale }=useCopy();
  const [attempt,setAttempt]=useState(0);
  const [catalog,setCatalog]=useState({status:'loading',plans:SAMPLE_PLANS});
  useEffect(()=>{
    const controller=new AbortController();
    let active=true;
    setCatalog({status:'loading',plans:SAMPLE_PLANS});
    const timer=setTimeout(()=>controller.abort(),4500);
    fetchPlans(controller.signal)
      .then(plans=>{if(active)setCatalog({status:'ready',plans});})
      .catch(()=>{if(active)setCatalog({status:'unavailable',plans:SAMPLE_PLANS});})
      .finally(()=>clearTimeout(timer));
    return ()=>{active=false;clearTimeout(timer);controller.abort();};
  },[attempt]);
  const { status, plans }=catalog;
  return <section className="pricing-section land-section" id="plans">
    <div className="land-shell">
      <Entrance><div className="section-intro"><h2>{c.plansTitle}</h2><p>{c.plansIntro}</p></div></Entrance>
      <div className="plan-notice" role="status">
        <p>{c.demoPricing}{status==='loading'?' '+c.refreshing:status==='unavailable'?' '+c.samplePlans:''}</p>
        {status==='unavailable'&&<button type="button" onClick={()=>setAttempt(n=>n+1)}><RotateCcw size={14} aria-hidden/>{c.retry}</button>}
      </div>
      <div className="pricing-grid">
        {plans.map((plan,i)=><Entrance key={plan.code} delay={i*.09}>
          <article className={`pricing-card ${plan.code==='basic'?'pricing-featured':''}`}>
            <h3>{c.planNames[plan.code]}</h3><p>{c.planDescriptions[plan.code]}</p>
            <div className="plan-price"><strong>{status==='ready'?(plan.demoPriceMinor===0?c.free:money(plan.demoPriceMinor,locale)):'—'}</strong>{status==='ready'&&plan.billingDays&&<span>{c.perMonth}</span>}</div>
            <ul>
              {[[plan.limits.restaurants,c.restaurants],[plan.limits.categoriesPerRestaurant,c.categoriesLimit],[plan.limits.productsPerRestaurant,c.productsLimit]].map(([limit,label])=>
                <li key={label}><Check size={18} aria-hidden/><span><b>{new Intl.NumberFormat(locale).format(limit)}</b> {label}</span></li>)}
            </ul>
          </article>
        </Entrance>)}
      </div>
      <div className="pricing-bottom"><MotionLink href="#demo" secondary>{c.planCTA}</MotionLink></div>
    </div>
  </section>;
}

function FAQ() {
  const { copy: c }=useCopy();
  const { reduced }=useAnimation();
  const [open,setOpen]=useState(null);
  const base=useId();
  return <section className="land-section land-shell faq-grid" id="faq">
    <Entrance><h2>{c.faqTitle}</h2></Entrance>
    <Entrance delay={.08} className="faq-list">
      {c.faqs.map(([question,answer],i)=><div className="faq-item" key={i}>
        <h3><button type="button" aria-expanded={open===i} aria-controls={`${base}-answer-${i}`}
          id={`${base}-question-${i}`} onClick={()=>setOpen(open===i?null:i)}>
          {question}<m.span animate={{rotate:open===i&&!reduced?45:0}} transition={{duration:reduced?0:.25}}><Plus size={21} aria-hidden style={reduced&&open===i?{transform:"rotate(45deg)"}:undefined}/></m.span>
        </button></h3>
        <div id={`${base}-answer-${i}`} role="region" aria-labelledby={`${base}-question-${i}`}>
          <AnimatePresence initial={false}>
            {open===i&&<m.div className="faq-answer" initial={reduced?false:{height:0,opacity:0}}
              animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}}
              transition={{duration:reduced?0:.3,ease:curves.standard}}><p>{answer}</p></m.div>}
          </AnimatePresence>
        </div>
      </div>)}
    </Entrance>
  </section>;
}

function Footer() {
  const { copy: c }=useCopy();
  const { reduced,systemReduced,setPreference }=useAnimation();
  return <>
    <section className="land-shell final-section">
      <Entrance>
        <div className="final-banner">
          <div className="final-decoration" aria-hidden><ScanLine size={220} strokeWidth={.45}/></div>
          <div><h2>{c.finalTitle}</h2><p>{c.finalIntro}</p></div>
          <MotionLink href="#demo" className="final-cta">{c.explore}</MotionLink>
        </div>
      </Entrance>
    </section>
    <footer className="land-footer land-shell">
      <div className="footer-brand"><Brand/><p>{c.footerTag}</p></div>
      <nav aria-label={c.navFeatures}><a href="#features">{c.navFeatures}</a><a href="#demo">{c.navDemo}</a><a href="#plans">{c.navPlans}</a><a href="#faq">{c.navFaq}</a></nav>
      <label className="land-motion-control">
        <input type="checkbox" role="switch" checked={reduced} disabled={systemReduced} onChange={e=>setPreference(e.target.checked)}/>
        <span>{c.motion}</span><span className="sr-only">{reduced?c.motionReduced:c.motionFull}</span>
      </label>
    </footer>
  </>;
}

export default function Landing() {
  const { copy:c, direction, locale }=useCopy();
  const { reduced }=useAnimation();
  const { scrollYProgress }=useScroll();
  const progress=useSpring(scrollYProgress,{stiffness:180,damping:30});
  const heroRef=useRef(null);
  const { scrollYProgress: heroProgress }=useScroll({target:heroRef,offset:['start start','end start']});
  const heroDrift=useTransform(heroProgress,[0,1],[0,36]);
  useEffect(()=>{document.title=`QR Menu · ${c.heroTag}`;document.querySelector('meta[name=description]')?.setAttribute('content',c.heroDescription);},[locale,c.heroTag,c.heroDescription]);
  return <div className="landing" id="top">
    {!reduced&&<m.div className="scroll-progress" aria-hidden style={{scaleX:progress,transformOrigin:direction==='rtl'?'right':'left'}}/>}
    <a className="skip-link" href="#landing-main">{c.skip}</a>
    <Header/>
    <main id="landing-main" tabIndex={-1}>
      <m.div ref={heroRef} className="land-hero-motion" style={reduced?undefined:{y:heroDrift}}><Hero/></m.div>
      <Features/>
      <Demo/>
      <Workflow/>
      <Pricing/>
      <FAQ/>
    </main>
    <Footer/>
  </div>;
}

export function NotFound() {
  const {copy:c}=useCopy();
  return <main className="land-shell land-notfound"><h1>{c.notFound}</h1><p>{c.notFoundText}</p><Link to="/" className="land-cta land-cta-primary">{c.backHome}</Link></main>;
}
