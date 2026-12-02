import { ArrowLeft, Check, Info, Moon, Sun, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { LinkStatus } from '../lib/realtime';
import type { EventRow } from '../lib/types';
import { useTheme } from '../theme';

export const fmtDateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export function fmtAgo(iso: string | null | undefined, now = Date.now()) {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export const greeting = (d = new Date()) => (d.getHours() < 12 ? 'Good morning' : d.getHours() < 18 ? 'Good afternoon' : 'Good evening');
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

/** The app's LyraLogo: the side-profile mark (tinted white in dark mode) and the "Lyra" wordmark. */
export function Logo({ height = 36, wordmark = true }: { height?: number; wordmark?: boolean }) {
  return (
    <span className="logo" style={{ ['--h' as string]: `${height}px` }} role="img" aria-label="Lyra">
      <img src="/lyra-mark.png" alt="" width={Math.round(height * (396 / 516))} height={height} />
      {wordmark ? <span className="wordmark" aria-hidden>Lyra</span> : null}
    </span>
  );
}

/** Round 44 px button with a sun / moon, like the app's header. Switches light ↔ dark from wherever it was pressed. */
export function ThemeButton() {
  const { dark, setMode } = useTheme();
  return (
    <button
      className="icon-btn"
      aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setMode(dark ? 'light' : 'dark', { x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
    >
      {dark ? <Sun size={20} /> : <Moon size={20} />}
    </button>
  );
}

/**
 * The app's Screen header row. Home passes `leading` (logo + its own layout). Other pages get a centred title with
 * the back arrow on the left and the theme button on the right; `sub` (e.g. live status) sits centred under it.
 */
export function TopBar({ title, back, leading, sub, children }: { title?: string; back?: string; leading?: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  if (leading)
    return (
      <header className="topbar">
        {leading}
        <div className="actions">{children}<ThemeButton /></div>
      </header>
    );
  return (
    <header className="topbar centered">
      <div className="side-slot">{back ? <a className="icon-btn" href={back} aria-label="Back"><ArrowLeft size={20} /></a> : null}</div>
      <div className="title-slot">
        {title ? <h1 className="title">{title}</h1> : null}
        {sub}
      </div>
      <div className="side-slot end">{children}<ThemeButton /></div>
    </header>
  );
}

export function Section({ title, action, children, i = 0 }: { title: string; action?: ReactNode; children: ReactNode; i?: number }) {
  return (
    <section className="section enter" style={{ ['--i' as string]: i }}>
      <div className="section-head"><h2 className="t-h2">{title}</h2>{action}</div>
      {children}
    </section>
  );
}

export function Notice({ children, tone }: { children: ReactNode; tone?: 'warning' }) {
  return <div className={`notice ${tone ?? ''}`} role="note"><Info size={18} aria-hidden /><div>{children}</div></div>;
}

export function Badge({ tone, children, live }: { tone?: 'success' | 'warning' | 'neutral'; children: ReactNode; live?: boolean }) {
  return <span className={`badge ${tone ?? ''} ${live ? 'live' : ''}`}><span className="dot" aria-hidden />{children}</span>;
}

/** Quiet live-update status: a small static dot and a word. Only a problem state uses colour. */
export function LinkBadge({ status }: { status: LinkStatus }) {
  const text = { connecting: 'Connecting…', live: 'Live', reconnecting: 'Reconnecting…', offline: 'Offline · saved data' }[status];
  return <span className={`link-status ${status}`} role="status" aria-live="polite"><span className="dot" aria-hidden />{text}</span>;
}

/** Centred dialog for longer text and confirmations (the app's Sheet). Esc or the scrim closes it. */
export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-root">
      <div className="scrim" onClick={onClose} />
      <div className="modal card" role="dialog" aria-modal="true" aria-label={title}>
        <div className="section-head"><h2 className="t-h2">{title}</h2><button className="icon-btn" aria-label="Close" onClick={onClose}><X size={18} /></button></div>
        <div className="stack">{children}</div>
        {footer ? <div className="stack" style={{ gap: 8 }}>{footer}</div> : null}
      </div>
    </div>
  );
}

/** "More info" pill that opens a Modal with the longer explanation. */
export function InfoButton({ title, label = 'More info', children }: { title: string; label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="info-pill" onClick={() => setOpen(true)}><Info size={14} />{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>{children}</Modal>
    </>
  );
}

export const STATUS_TEXT: Record<EventRow['status'], string> = { recorded: 'Not acknowledged', acknowledged: 'Acknowledged', resolved: 'Resolved' };

export function StatusBadge({ e }: { e: Pick<EventRow, 'status' | 'outcome'> }) {
  if (e.outcome === 'cancelled') return <Badge tone="neutral">Cancelled by wearer</Badge>;
  return <Badge tone={e.status === 'recorded' ? 'warning' : e.status === 'resolved' ? 'success' : undefined}>{STATUS_TEXT[e.status]}</Badge>;
}

export function Kv({ k, v }: { k: string; v: ReactNode }) {
  return <div className="kv"><span>{k}</span><span>{v}</span></div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card"><p className="empty" role="status">{children}</p></div>;
}

export function Skeleton({ h = 88, n = 3 }: { h?: number; n?: number }) {
  return <div className="stack" aria-busy="true" aria-label="Loading">{Array.from({ length: n }, (_, i) => <div key={i} className="skeleton" style={{ height: h }} />)}</div>;
}

export function ErrorNote({ error }: { error: string | null }) {
  return error ? <p role="alert" className="t-small" style={{ color: 'var(--c-danger)' }}>{error}</p> : null;
}

/** The app's Segmented control: inset track, a raised thumb that slides to the selected option. */
export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState({ x: 0, w: 0 });
  useLayoutEffect(() => {
    const el = track.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
    if (!el) return;
    setThumb({ x: el.offsetLeft, w: el.offsetWidth });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [value, options.length]);
  return (
    <div className="seg" role="tablist" aria-label={label} ref={track}>
      <span className="thumb" aria-hidden style={{ width: thumb.w, transform: `translateX(${thumb.x - 4}px)`, left: 4 }} />
      {options.map((o) => (
        <button key={o.value} role="tab" aria-selected={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/* ---------- Toast: short confirmation after an action ---------- */
const ToastCtx = createContext<(msg: string) => void>(() => undefined);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; k: number } | null>(null);
  const show = useCallback((text: string) => setMsg({ text, k: Date.now() }), []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 2400);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? <div key={msg.k} className="toast" role="status"><Check size={16} />{msg.text}</div> : null}
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);
