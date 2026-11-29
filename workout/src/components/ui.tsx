import { AnimatePresence, motion, useDragControls, useReducedMotion } from 'framer-motion';
import { type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { dur, spring, tween } from '../lib/motion';
import { navigate } from '../lib/router';

// ---- the component set (DESIGN.md §3). One-off styles are gone; screens compose these. ----

type Variant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'ghost';
/** Button: primary (the one action per screen), secondary, tertiary (text). States: default, pressed (100 ms
 *  dip), disabled (40 %), loading (spinner; the label keeps the width so nothing shifts). `ghost` = tertiary. */
export function Button({ variant = 'secondary', icon, children, className = '', size = 'md', loading, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; size?: 'md' | 'lg' | 'xl'; loading?: boolean }) {
  const v = {
    primary: 'ember-btn',
    secondary: 'btn-secondary',
    tertiary: 'btn-tertiary',
    ghost: 'btn-tertiary',
    danger: 'btn-secondary !text-[#FFB59A]',
  }[variant];
  const s = { md: 'h-12 px-5', lg: 'h-14 px-6', xl: 'h-16 px-7' }[size];
  return (
    <button type="button" aria-busy={loading || undefined} disabled={rest.disabled || loading}
      className={`relative inline-flex select-none items-center justify-center rounded-[var(--r-m)] font-semibold ${s} ${v} ${className}`} {...rest}>
      <span className="btn-label inline-flex items-center justify-center gap-2">
        {icon && <Icon name={icon} size={20} />}
        {children}
      </span>
      {loading && <span className="btn-spin" aria-hidden="true" />}
    </button>
  );
}

const ACCENT = { strength: 'band70', conditioning: 'band70 band-teal', recovery: 'band70 band-gold', rest: 'band70 band-brown' } as const;
export type Accent = keyof typeof ACCENT;
export const accentClass = (k?: string) => (k && k in ACCENT ? ACCENT[k as Accent] : '');

/** Card: the one surface. `accent` adds the 3 px edge for a day type; nothing else decorates it. */
export function Card({ children, className = '', as: As = 'section', raised, accent, ...rest }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; raised?: boolean; accent?: string } & HTMLAttributes<HTMLElement>) {
  return <As className={`${raised ? 'lit-raised' : 'lit'} ${accentClass(accent)} ${className}`} {...rest}>{children}</As>;
}

/** Section label: the typewriter, small caps. The only place the typewriter is used. */
export function Label({ children, className = '', as: As = 'p' }: { children: ReactNode; className?: string; as?: 'p' | 'h2' | 'h3' | 'span' }) {
  return <As className={`label ${className}`}>{children}</As>;
}

/** List row: leading visual, title + detail, trailing value, optional chevron. A link, a button or static. */
export function ListRow({ title, detail, leading, value, trailing, href, onClick, chevron = !!(href || onClick), className = '', ariaLabel }: {
  title: ReactNode; detail?: ReactNode; leading?: ReactNode; value?: ReactNode; trailing?: ReactNode; href?: string; onClick?: () => void; chevron?: boolean; className?: string; ariaLabel?: string;
}) {
  const body = (
    <>
      {leading}
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{title}</span>
        {detail && <span className="mt-0.5 block t-caption text-smoke">{detail}</span>}
      </span>
      {value != null && <span className="shrink-0 whitespace-nowrap text-right t-caption text-ash">{value}</span>}
      {trailing}
      {chevron && <Icon name="chevR" size={18} className="shrink-0 text-smoke" />}
    </>
  );
  const cls = `row ${href || onClick ? 'press-row' : ''} ${className}`;
  if (href) return <a href={`#${href}`} aria-label={ariaLabel} onClick={(e) => { e.preventDefault(); if (onClick) onClick(); else navigate(href); }} className={cls}>{body}</a>;
  if (onClick) return <button type="button" aria-label={ariaLabel} onClick={onClick} className={cls}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

export function Chip({ children, tone, className = '' }: { children: ReactNode; tone?: 'amber' | 'done'; className?: string }) {
  return <span className={`chip ${tone === 'amber' ? '!text-amber-core' : tone === 'done' ? '!bg-chalk !text-void' : ''} ${className}`}>{children}</span>;
}

/** Segmented control (radiogroup): equal segments, 44 px tall. */
export function SegmentedControl<T extends string>({ value, options, onChange, label, className = '' }: { value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; label: string; className?: string }) {
  return (
    <div className={`seg ${className}`} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)} className="press">{o.label}</button>
      ))}
    </div>
  );
}

/** Empty state: what this screen will hold, why it matters, and the one action that fills it. */
export function EmptyState({ title, body, action, children, className = '' }: { title: string; body: ReactNode; action?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <Card className={`p-6 ${className}`}>
      <h2 className="t-title">{title}</h2>
      <p className="mt-2 max-w-md text-ash">{body}</p>
      {children}
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}

/** Chart frame: label, the headline value, a legend of only the series that are drawn, the chart or its empty state. */
export function ChartFrame({ label, value, legend, controls, children, empty, className = '' }: {
  label: string; value?: ReactNode; legend?: { key: string; label: string; swatch: ReactNode }[]; controls?: ReactNode; children: ReactNode; empty?: ReactNode; className?: string;
}) {
  return (
    <Card className={`p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Label as="h2">{label}</Label>
          {value && <div className="mt-2">{value}</div>}
        </div>
        {controls}
      </div>
      {empty ?? (
        <>
          {legend && legend.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 t-caption text-ash" aria-label="Legend">
              {legend.map((l) => <li key={l.key} className="inline-flex items-center gap-1.5">{l.swatch}{l.label}</li>)}
            </ul>
          )}
          <div className="mt-3">{children}</div>
        </>
      )}
    </Card>
  );
}

// ---- toast: one at a time, docked above the bars; polite live region ----
type ToastMsg = { id: number; text: string; action?: { label: string; run: () => void } };
let toastState: ToastMsg | null = null;
const toastSubs = new Set<() => void>();
let toastTimer = 0;
export function toast(text: string, action?: ToastMsg['action'], ms = action ? 8000 : 2600) {
  toastState = { id: Date.now(), text, action };
  toastSubs.forEach((f) => f());
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { toastState = null; toastSubs.forEach((f) => f()); }, ms);
}
export function Toaster() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); toastSubs.add(f); return () => { toastSubs.delete(f); }; }, []);
  const t = toastState;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[80] flex justify-center px-4" style={{ bottom: 'calc(var(--dock, 0px) + 12px + var(--safe-b))' }} role="status" aria-live="polite">
      <AnimatePresence>
        {t && (
          <motion.div key={t.id} className="pointer-events-auto flex min-h-[48px] max-w-md items-center gap-3 rounded-[var(--r-m)] bg-[#221E1A] py-2 pl-4 pr-2 shadow-[var(--e-2)]"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0, transition: tween(dur.s, 'decel') }} exit={{ opacity: 0, transition: tween(dur.xs, 'accel') }}>
            <span className="flex-1">{t.text}</span>
            {t.action && <button type="button" className="press h-11 rounded-[6px] px-3 font-semibold text-amber-core" onClick={() => { t.action!.run(); toastState = null; toastSubs.forEach((f) => f()); }}>{t.action.label}</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Numerals in the display face with fixed digit slots, so counting timers never jitter. */
export function Num({ value, className = '', slot = 0.56 }: { value: string | number; className?: string; slot?: number }) {
  const s = String(value);
  return (
    <span className={`display inline-flex items-baseline ${className}`}>
      <span className="sr-only">{s}</span>
      {s.split('').map((c, i) => (
        <span key={i} aria-hidden="true" className="inline-block text-center" style={/\d/.test(c) ? { width: `${slot}em` } : undefined}>{c}</span>
      ))}
    </span>
  );
}

/** Progress ring: gradient stroke that sweeps with a slight settle. */
export function Ring({ value, size = 56, stroke = 5, children, label, tone = 'ember', glow }:
  { value: number; size?: number; stroke?: number; children?: ReactNode; label?: string; tone?: 'ember' | 'chalk' | 'rim' | 'sunset' | 'yellow' | 'teal' | 'pink'; glow?: boolean }) {
  const reduce = useReducedMotion();
  const id = useId().replace(/:/g, '');
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const stops = { ember: ['#F2B04A', '#E8862F'], chalk: ['#FFFFFF', '#CFC9C0'], rim: ['#E8DFCF', '#A39C90'], sunset: ['#FFD36B', '#E2566E'], yellow: ['#FFE97A', '#F6B84B'], teal: ['#6FE6D6', '#2E9A92'], pink: ['#FF8FBF', '#E2566E'] }[tone];
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true" style={glow && v > 0 ? { filter: `drop-shadow(0 0 ${stroke * 1.6}px ${tone === 'ember' || tone === 'sunset' ? 'rgba(240,127,60,0.55)' : 'rgba(255,255,255,0.18)'})` } : undefined}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={stops[0]} /><stop offset="1" stopColor={stops[1]} /></linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={`url(#${id})`} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={false} animate={{ strokeDashoffset: c * (1 - v) }}
          transition={reduce ? { duration: 0 } : spring.soft}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

export function Stepper({ value, onChange, step, min = 0, max = 999, unit, label, size = 'md' }:
  { value: number; onChange: (v: number) => void; step: number; min?: number; max?: number; unit?: string; label: string; size?: 'md' | 'xl' }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const big = size === 'xl';
  // the number kicks in the direction it changed (up for +, down for −), like a counter wheel advancing
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(value);
  useEffect(() => {
    const d = Math.sign(value - last.current); last.current = value;
    const input = box.current?.querySelector('input');
    if (!d || !input || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    input.animate([{ transform: `translateY(${d * -16}px)`, opacity: 0.25 }, { transform: 'translateY(0)', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)' });
  }, [value]);
  if (big) {
    return (
      <div ref={box} className="flex flex-col items-center" role="group" aria-label={label}>
        <label className="flex w-full flex-col items-center">
          <input
            inputMode="decimal" value={value} aria-label={label}
            onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); if (!Number.isNaN(n)) onChange(clamp(n)); }}
            onFocus={(e) => e.currentTarget.select()}
            className="t-hero tnum w-full bg-transparent text-center text-chalk outline-none"
          />
          {unit && <span className="label -mt-1">{unit}</span>}
        </label>
        <div className="mt-2 flex gap-3">
          <button type="button" className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-full bg-white/[0.06] text-ash shadow-lit press hover:text-chalk" onClick={() => onChange(clamp(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}><Icon name="minus" size={22} /></button>
          <button type="button" className="grid h-12 w-12 sm:h-14 sm:w-14 place-items-center rounded-full bg-white/[0.06] text-ash shadow-lit press hover:text-chalk" onClick={() => onChange(clamp(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}><Icon name="plus" size={22} /></button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-1" role="group" aria-label={label}>
      <button type="button" className={`grid shrink-0 place-items-center rounded-full bg-white/[0.06] text-ash shadow-lit press hover:text-chalk ${big ? 'h-14 w-14' : 'h-12 w-12'}`} onClick={() => onChange(clamp(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}>
        <Icon name="minus" size={big ? 22 : 18} />
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center">
        <input
          inputMode="decimal" value={value} aria-label={label}
          onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); if (!Number.isNaN(n)) onChange(clamp(n)); }}
          onFocus={(e) => e.currentTarget.select()}
          className="t-num w-full bg-transparent text-center text-chalk outline-none"
        />
        {unit && <span className="label -mt-0.5">{unit}</span>}
      </label>
      <button type="button" className={`grid shrink-0 place-items-center rounded-full bg-white/[0.06] text-ash shadow-lit press hover:text-chalk ${big ? 'h-14 w-14' : 'h-12 w-12'}`} onClick={() => onChange(clamp(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}>
        <Icon name="plus" size={big ? 22 : 18} />
      </button>
    </div>
  );
}

export function Toggle({ checked, onChange, label, detail, icon }: { checked: boolean; onChange: (v: boolean) => void; label: string; detail?: string; icon?: IconName }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="press-row group flex min-h-[56px] w-full items-center justify-between gap-4 py-2 text-left">
      <span className="flex items-center gap-3">
        {icon && <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--r-s)] bg-white/[0.05] text-ash"><Icon name={icon} size={20} /></span>}
        <span>
          <span className="block font-semibold">{label}</span>
          {detail && <span className="t-caption block text-smoke">{detail}</span>}
        </span>
      </span>
      <span className={`relative h-8 w-14 shrink-0 rounded-full transition-colors duration-300 ${checked ? 'bg-chalk' : 'bg-slate'}`}>
        <span className={`toggle-knob absolute top-1 h-6 w-6 rounded-full shadow ${checked ? 'left-7 bg-void' : 'left-1 bg-smoke'}`} />
      </span>
    </button>
  );
}

/** Bottom sheet (HIG sheets, M3 bottom sheets): grabber, two detents (medium, large), drag down to dismiss,
 *  drag up to expand. Focuses itself, traps Tab, Esc closes, restores focus. Centred dialog on wide screens. */
export function Sheet({ open, onClose, title, children, detent: initial = 'medium' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; detent?: 'medium' | 'large' }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const drag = useDragControls();
  const [detent, setDetent] = useState(initial);
  useEffect(() => { if (open) setDetent(initial); }, [open, initial]);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab' && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    // keyboard avoidance: a focused field scrolls into the part of the sheet the keyboard leaves visible
    const f = (e: FocusEvent) => { const t = e.target as HTMLElement; if (t.matches('input, textarea')) setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 250); };
    window.addEventListener('keydown', k);
    ref.current?.addEventListener('focusin', f);
    const node = ref.current;
    return () => { window.removeEventListener('keydown', k); node?.removeEventListener('focusin', f); prev?.focus?.(); };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
          <motion.div className="absolute inset-0 bg-black/75" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: tween(dur.m, 'decel') }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} onClick={onClose} />
          <motion.div
            ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
            initial={reduce ? { opacity: 0 } : { y: '100%' }} animate={{ y: 0, opacity: 1 }} exit={reduce ? { opacity: 0 } : { y: '100%', transition: tween(dur.s, 'accel') }}
            transition={reduce ? tween(dur.s) : spring.firm}
            drag={reduce ? false : 'y'} dragControls={drag} dragListener={false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.08, bottom: 0.7 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 700) onClose(); else if (i.offset.y < -40 || i.velocity.y < -500) setDetent('large'); }}
            style={{ maxHeight: detent === 'large' ? '92dvh' : '64dvh' }}
            className="relative flex w-full max-w-lg flex-col rounded-t-[var(--r-l)] bg-[#1A1714] shadow-[var(--e-3)] outline-none transition-[max-height] duration-300 sm:rounded-[var(--r-l)]"
          >
            <div className="shrink-0 touch-none px-6 pt-2" onPointerDown={(e) => drag.start(e)}>
              <div className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-white/[0.22]" aria-hidden="true" />
              <div className="mb-4 flex items-center justify-between gap-4">
                <h2 className="t-title">{title}</h2>
                <button type="button" onClick={onClose} className="-mr-2 grid h-11 w-11 place-items-center rounded-full text-ash hover:bg-white/5" aria-label="Close">
                  <Icon name="close" />
                </button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-[calc(24px+var(--safe-b))]">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-[var(--r-m)] bg-white/[0.04] ${className}`} aria-hidden="true" />;
}
