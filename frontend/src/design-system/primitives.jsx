import { useEffect, useId, useRef } from 'react';
import { m, AnimatePresence } from 'motion/react';
import { AlertCircle, Check, CheckCircle2, Clock3, LoaderCircle, X } from 'lucide-react';
import { useAnimation, spring } from './motion.jsx';
import { useLocale } from './locale.jsx';

export function Button({ children, variant = 'primary', loading = false, disabled, icon: Icon, className = '', type = 'button', ...props }) {
  const { press } = useAnimation();
  return (
    <m.button type={type} className={`button button--${variant} ${className}`}
      disabled={disabled || loading} aria-busy={loading || undefined}
      {...(!disabled && !loading ? press : {})} {...props}>
      {loading ? <LoaderCircle className="spinner" size={17} aria-hidden /> : Icon ? <Icon size={17} aria-hidden /> : null}
      <span>{children}</span>
    </m.button>
  );
}

const statusIcons = { success: CheckCircle2, neutral: Clock3, warning: AlertCircle, danger: AlertCircle };

export function Status({ tone = 'success', children }) {
  const Icon = statusIcons[tone] || statusIcons.neutral;
  return <span className={`status status--${tone}`}><Icon size={14} aria-hidden />{children}</span>;
}

export function Skeleton({ className = '' }) {
  return <span aria-hidden="true" className={`skeleton ${className}`} />;
}

export function Field({ label, error, hint, id: providedId, ...props }) {
  const generatedId = useId();
  const id = providedId || generatedId;
  const descriptionId = `${id}-description`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? descriptionId : undefined} {...props} />
      {(error || hint) && <p id={descriptionId} className={error ? 'field-error' : 'field-hint'} role={error ? 'alert' : undefined}>{error || hint}</p>}
    </div>
  );
}

export function Dialog({ open, onClose, title, children, confirmLabel }) {
  const ref = useRef(null);
  const opener = useRef(null);
  const titleId = useId();
  const { t } = useLocale();
  useEffect(() => {
    const el = ref.current;
    if (open && !el.open) {
      opener.current = document.activeElement;
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  return (
    <dialog ref={ref} className="dialog" aria-labelledby={titleId}
      onClose={() => { opener.current?.focus(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="dialog-body">
        <div className="dialog-top">
          <span className="dialog-icon"><Check size={24} aria-hidden /></span>
          <button className="icon-button" type="button" aria-label={t.close} onClick={() => ref.current.close()}><X size={22} aria-hidden /></button>
        </div>
        <h2 id={titleId}>{title}</h2>
        <p>{children}</p>
        <Button onClick={() => ref.current.close()}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}

export function Toast({ message, onDismiss }) {
  const { reduced } = useAnimation();
  const { t } = useLocale();
  return (
    <div className="toast-layer" aria-live="polite" aria-atomic="true">
      <AnimatePresence initial={false}>
        {message && <m.div className="toast" key="toast"
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduced ? { opacity: 1 } : { opacity: 0, y: 6 }}
          transition={reduced ? { duration: 0 } : spring}>
          {message.tone === "danger" ? <AlertCircle size={20} aria-hidden /> : message.tone === "neutral" ? <Clock3 size={20} aria-hidden /> : <CheckCircle2 size={20} aria-hidden />}
          <span>{message.text}</span>
          <button className="icon-button" type="button" onClick={onDismiss} aria-label={t.dismiss}><X size={18} aria-hidden /></button>
        </m.div>}
      </AnimatePresence>
    </div>
  );
}
