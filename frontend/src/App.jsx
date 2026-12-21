import { useCallback, useEffect, useRef, useState } from 'react';
import { m, AnimatePresence } from 'motion/react';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, ChevronDown, CircleCheck,
  Clipboard, Globe2, LayoutDashboard, QrCode, RotateCcw, ScanLine,
  Sparkles, SlidersHorizontal, WandSparkles,
} from 'lucide-react';
import { Button, Dialog, Field, Skeleton, Status, Toast } from './design-system/primitives.jsx';
import { useLocale } from './design-system/locale.jsx';
import { languages } from './design-system/messages.js';
import { curves, timing, spring, useAnimation } from './design-system/motion.jsx';

const palette = [
  { hex: '#102D26', key: 'forest' },
  { hex: '#167D62', key: 'emerald' },
  { hex: '#D8F0E3', key: 'mint' },
  { hex: '#F8F7F3', key: 'ivory' },
  { hex: '#E8AD57', key: 'honey' },
];
const chartValues = [27, 46, 38, 70, 56, 92, 75];

function Brand() {
  return (
    <a className="brand" href="#top">
      <span className="brand-mark" aria-hidden><ScanLine size={22} strokeWidth={2.1}/><span /></span>
      <span dir="ltr" className="brand-name">QR<span>Menu</span><span className="brand-dot">.</span></span>
    </a>
  );
}

function Header() {
  const { t, locale, setLocale } = useLocale();
  return (
    <header className="site-header">
      <div className="shell header-content">
        <div className="brand-group"><Brand /><span className="studio-label">{t.studio}</span></div>
        <nav aria-label={t.navigation} className="section-nav">
          <a href="#identity">{t.overview}</a><a href="#components">{t.components}</a><a href="#motion">{t.motion}</a>
        </nav>
        <div className="language-control">
          <Globe2 aria-hidden size={17} />
          <select id="language" aria-label={t.language} value={locale} onChange={(e) => setLocale(e.target.value)}>
            {languages.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <ChevronDown size={15} aria-hidden className="select-chevron"/>
        </div>
      </div>
    </header>
  );
}

function DashboardPreview({ replayKey }) {
  const { t } = useLocale();
  const { reveal, reduced } = useAnimation();
  return (
    <div className="preview-stage" aria-label={t.previewCaption}>
      <div className="stage-grid" aria-hidden />
      <div className="stage-heading"><span className="stage-light"/>{t.previewCaption}<span className="stage-sample">{t.sample}</span></div>
      <div className="stage-content" key={replayKey}>
        <m.div className="dashboard-mock" {...reveal(0.12)}>
          <div className="dashboard-top">
            <div className="mock-avatar"><LayoutDashboard size={19} aria-hidden/></div>
            <div className="mock-header-text"><strong>{t.dashboard}</strong><small>{t.sample}</small></div>
            <span className="mock-date">{t.today}</span>
          </div>
          <div className="mock-stats">
            <div className="mock-stat"><span>{t.visits}</span><strong dir="ltr">2,840</strong><small className="mock-trend"><ArrowUpRight aria-hidden size={12}/> 18.4%</small></div>
            <div className="mock-stat"><span>{t.products}</span><strong>48</strong><small><BookOpen aria-hidden size={12}/> {t.menu}</small></div>
          </div>
          <div className="mock-chart">
            <div className="mock-chart-header"><strong>{t.scans}</strong><span className="chart-indicator" /></div>
            <div className="chart-bars" aria-hidden>
              {chartValues.map((height, i) => <div className="bar-column" key={i}>
                <div className="bar-track"><m.span className={i === 5 ? 'bar-highlight' : ''} style={{ height: height + '%' }}
                  initial={{ scaleY: reduced ? 1 : 0 }} animate={{ scaleY: 1 }}
                  transition={{ duration: reduced ? 0 : 0.68, delay: reduced ? 0 : 0.22 + i * 0.055, ease: curves.standard }}/></div>
                <span>{t.days[i]}</span>
              </div>)}
            </div>
          </div>
        </m.div>
        <m.div className="publish-float" {...reveal(0.48)}>
          <span className="qr-tile"><QrCode size={30} strokeWidth={1.8} aria-hidden /></span>
          <div><small>{t.menuStatus}</small><strong>{t.published}</strong></div>
          <span className="publish-check"><CircleCheck size={19} aria-hidden /></span>
        </m.div>
      </div>
      <div className="stage-bottom"><ScanLine size={17} aria-hidden/><span dir="ltr">QR Menu</span></div>
    </div>
  );
}

function SectionHeading({ icon: Icon, title, description }) {
  return (
    <div className="section-heading">
      <div className="section-symbol"><Icon size={22} aria-hidden /></div>
      <div><h2>{title}</h2><p>{description}</p></div>
    </div>
  );
}

function Identity({ notify }) {
  const { t } = useLocale();
  const { press } = useAnimation();
  async function copyColor(hex) {
    try {
      await navigator.clipboard.writeText(hex);
      notify(t.copied + ': ' + hex);
    } catch {
      notify(t.copyFailed, "danger");
    }
  }
  return (
    <section id="identity" className="studio-section">
      <SectionHeading icon={Sparkles} title={t.system} description={t.systemDescription}/>
      <div className="identity-grid">
        <div className="panel palette-panel">
          <h3>{t.colors}</h3>
          <div className="swatches">
            {palette.map(({ hex, key }, i) => (
              <m.button key={key} className="swatch" aria-label={`${t.swatches[i]} ${hex} — ${t.colorCopy}`}
                onClick={() => copyColor(hex)} {...press}>
                <span className={`swatch-color swatch-${key}`}><Clipboard className="swatch-copy" size={17} aria-hidden /></span>
                <span className="swatch-name">{t.swatches[i]}</span>
                <span className="swatch-hex" dir="ltr">{hex}</span>
              </m.button>
            ))}
          </div>
        </div>
        <div className="panel type-panel">
          <h3>{t.typography}</h3>
          <p className="type-display">{t.typeSample}</p>
          <p className="type-body">{t.typeBody}</p>
          <div className="type-fonts" dir="ltr"><span>Manrope</span><span>Newsreader</span><span>Noto Sans Arabic</span></div>
        </div>
      </div>
    </section>
  );
}

function Components({ notify }) {
  const { t } = useLocale();
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [name, setName] = useState('');
  const [validated, setValidated] = useState(false);
  const pending = useRef(null);
  useEffect(() => () => clearTimeout(pending.current), []);
  const nameInvalid = validated && !name.trim();
  function save() {
    if (pending.current) return;
    setBusy(true);
    pending.current = setTimeout(() => {
      pending.current = null;
      setBusy(false);
      notify(t.savedMessage);
    }, 650);
  }
  function cancel() {
    clearTimeout(pending.current);
    pending.current = null;
    setBusy(false);
    notify(t.canceled, "neutral");
  }
  return (
    <section id="components" className="studio-section">
      <SectionHeading icon={SlidersHorizontal} title={t.interactions} description={t.interactionsDescription}/>
      <div className="component-grid">
        <div className="panel action-panel">
          <h3>{t.actions}</h3>
          <p>{t.actionsDescription}</p>
          <div className="button-examples">
            <Button icon={Check} loading={busy} onClick={save}>{busy ? t.saving : t.primary}</Button>
            <Button variant="secondary" onClick={() => setDialog(true)}>{t.secondary}</Button>
            <Button variant="ghost" onClick={cancel}>{t.ghost}</Button>
            <Button disabled>{t.disabled}</Button>
          </div>
        </div>
        <div className="panel field-panel">
          <h3>{t.form}</h3>
          <p>{t.formDescription}</p>
          <form noValidate onSubmit={(event) => { event.preventDefault(); setValidated(true); if (name.trim()) notify(t.valid); }}>
            <Field label={t.name} id="restaurant-name" placeholder={t.namePlaceholder} value={name}
              autoComplete="off" onChange={(event) => setName(event.target.value)} error={nameInvalid ? t.required : undefined} required />
            <Button variant="secondary" type="submit">{t.validate}</Button>
          </form>
        </div>
        <div className="panel status-panel">
          <h3>{t.status}</h3>
          <div className="status-list">
            <Status>{t.live}</Status><Status tone="neutral">{t.draft}</Status>
            <Status tone="warning">{t.warning}</Status><Status tone="danger">{t.error}</Status>
          </div>
        </div>
      </div>
      <Dialog open={dialog} onClose={() => setDialog(false)} title={t.modalTitle} confirmLabel={t.confirm}>{t.modalBody}</Dialog>
    </section>
  );
}

function MotionStudio() {
  const { t } = useLocale();
  const { reduced, systemReduced, setPreference, reveal } = useAnimation();
  const [sequence, setSequence] = useState(0);
  const [loading, setLoading] = useState(false);
  const playbackTimer = useRef(null);
  useEffect(() => () => clearTimeout(playbackTimer.current), []);
  function play() {
    if (playbackTimer.current) return;
    setLoading(true);
    playbackTimer.current = setTimeout(() => {
      playbackTimer.current = null;
      setSequence((n) => n + 1);
      setLoading(false);
    }, 850);
  }
  return (
    <section className="studio-section motion-section" id="motion">
      <SectionHeading icon={WandSparkles} title={t.motionHeading} description={t.motionDescription}/>
      <div className="motion-grid">
        <div className="panel motion-control-panel">
          <div className="motion-control-top">
            <div><h3>{t.motionMode}</h3><p>{t.motionHelp}</p></div>
            <label className="switch" aria-label={t.motionLabel}>
              <input type="checkbox" role="switch" checked={reduced} disabled={systemReduced}
                onChange={(event) => setPreference(event.target.checked)} aria-label={t.motionLabel}/>
              <span className="switch-track"><span /></span>
            </label>
          </div>
          <span className="motion-state">{systemReduced ? t.systemReduced : reduced ? t.reducedMotion : t.fullMotion}</span>
          <h3 className="timing-heading">{t.duration}</h3>
          <div className="timings">
            {[[t.micro,timing.feedback],[t.transition,timing.transition],[t.entrance,timing.entrance]].map(([label, seconds]) =>
              <div className="timing-row" key={label}><span>{label}</span><span className="timing-track"><span style={{ width: `${seconds / 0.56 * 100}%` }}/></span><span dir="ltr">{Math.round(seconds * 1000)} ms</span></div>
            )}
          </div>
        </div>
        <div className="motion-playground">
          <div className="motion-playground-bg" aria-hidden/>
          <div className="motion-preview-slot" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            {loading ? <m.div key="loading" className="motion-demo-card motion-skeleton" role="status" aria-label={t.loadingPreview}
              {...reveal(0)} exit={{ opacity: reduced ? 1 : 0, transition: { duration: reduced ? 0 : 0.12 } }}>
              <Skeleton className="skeleton-icon"/>
              <div><Skeleton className="skeleton-line"/><Skeleton className="skeleton-line skeleton-short"/></div>
              <Skeleton className="skeleton-pill"/>
              <span className="sr-only">{t.loadingPreview}</span>
            </m.div> : <m.div key={sequence} className="motion-demo-card" {...reveal(0)}
              exit={reduced ? { opacity: 1, transition: { duration: 0 } } : { opacity: 0, y: -8, transition: { duration: 0.14 } }}>
              <m.span className="demo-check" initial={reduced ? { scale: 1 } : { scale: 0.65 }} animate={{ scale: 1 }}
                transition={reduced ? { duration: 0 } : { ...spring, delay: 0.12 }}><Check size={24} aria-hidden /></m.span>
              <div><strong>{t.motionCard}</strong><small>{t.motionCardDetail}</small></div>
              <Status>{t.success}</Status>
            </m.div>}
          </AnimatePresence>
          </div>
          <Button variant="light" icon={RotateCcw} disabled={loading} onClick={play}>{loading ? t.loadingPreview : t.play}</Button>
        </div>
      </div>
    </section>
  );
}

export default function App() {
  const { t, direction } = useLocale();
  useEffect(() => { document.title = `QR Menu · ${t.studio}`; document.querySelector("meta[name=description]")?.setAttribute("content", t.systemDescription); }, [t]);
  const { reveal } = useAnimation();
  const [replay, setReplay] = useState(0);
  const [message, setMessage] = useState(null);
  const timer = useRef(null);
  const nextToast = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const dismiss = useCallback(() => { clearTimeout(timer.current); setMessage(null); }, []);
  const notify = useCallback((text, tone = "success") => {
    clearTimeout(timer.current);
    setMessage({ text, tone, id: ++nextToast.current });
    timer.current = setTimeout(() => setMessage(null), 4600);
  }, []);
  const DirectionArrow = direction === 'rtl' ? ArrowLeft : ArrowRight;
  return (
    <div id="top">
      <a className="skip-link" href="#main-content">{t.skip}</a>
      <Header />
      <main id="main-content" className="shell" tabIndex={-1}>
        <section className="hero">
          <div className="hero-copy">
            <m.div className="hero-eyebrow" {...reveal()}><span />{t.preview}</m.div>
            <m.h1 {...reveal(0.07)}>{t.titleA}<br/><em>{t.titleB}</em></m.h1>
            <m.p className="hero-description" {...reveal(0.14)}>{t.intro}</m.p>
            <m.div className="hero-actions" {...reveal(0.21)}>
              <a className="button button--primary anchor-button" href="#components">{t.explore}<DirectionArrow size={18} aria-hidden /></a>
              <Button variant="ghost" icon={RotateCcw} onClick={() => setReplay((n) => n + 1)}>{t.replay}</Button>
            </m.div>
          </div>
          <DashboardPreview replayKey={replay} />
        </section>
        <Identity notify={notify}/>
        <Components notify={notify}/>
        <MotionStudio />
      </main>
      <footer className="shell footer"><Brand/><p>{t.footer}</p></footer>
      <Toast message={message} onDismiss={dismiss}/>
    </div>
  );
}
