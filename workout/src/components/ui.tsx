import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { createPortal } from 'react-dom';
import { type ButtonHTMLAttributes, type ReactNode, useEffect, useRef } from 'react';
import { Icon, type IconName } from './Icon';
import { dur, spring, tween } from '../lib/motion';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'secondary', icon, children, className = '', size = 'md', ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; size?: 'md' | 'lg' | 'xl' }) {
  const v = {
    primary: 'ember-btn',
    secondary: 'pill-glass text-chalk hover:bg-steel',
    ghost: 'bg-transparent text-accent hover:bg-white/[0.04]',
    danger: 'bg-alert/[0.12] text-alert hover:bg-alert/20',
  }[variant];
  const s = { md: 'h-12 px-5 text-[15px] rounded-full', lg: 'h-14 px-7 text-[16px] rounded-full', xl: 'h-16 px-8 text-[17px] rounded-full' }[size];
  return (
    <button type="button" className={`press inline-flex select-none items-center justify-center gap-2 font-semibold tracking-[-0.01em] disabled:opacity-40 ${s} ${v} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={size === 'md' ? 18 : 20} weight="bold" />}
      {children}
    </button>
  );
}

export function Card({ children, className = '', as: As = 'section', raised }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; raised?: boolean }) {
  return <As className={`${raised ? 'lit-raised' : 'lit'} band70 ${className}`}>{children}</As>;
}

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`label ${className}`}>{children}</p>;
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

const TONE: Record<string, string> = {
  ember: '#FF8A4C', yellow: '#FF8A4C', sunset: '#FF6B7A', coral: '#FF6B7A', pink: '#FF6B7A', teal: '#8C9BFF', chalk: '#F7F2EC', rim: '#B3B6D1',
  move: '#FF6B7A', habit: '#FF8A4C', streak: '#8C9BFF',
};
const alpha = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

/** Progress ring: a thick round-capped arc over a tinted track of the same colour. */
export function Ring({ value, size = 56, stroke = 5, children, label, tone = 'ember' }:
  { value: number; size?: number; stroke?: number; children?: ReactNode; label?: string; tone?: 'ember' | 'chalk' | 'rim' | 'sunset' | 'yellow' | 'teal' | 'pink' | 'coral' | 'move' | 'habit' | 'streak'; glow?: boolean }) {
  const reduce = useReducedMotion();
  const sw = Math.max(3, stroke);
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const col = TONE[tone] ?? TONE.ember;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} stroke={alpha(col, 0.2)} strokeWidth={sw} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={sw} fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v) }}
          transition={reduce ? { duration: 0 } : { duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/** Concentric activity rings, outermost first. Each value is 0..1 (over 1 draws a second lap). */
export function ActivityRings({ rings, size = 132, stroke = 15, gap = 2.5, label }:
  { rings: { value: number; tone: 'move' | 'habit' | 'streak' }[]; size?: number; stroke?: number; gap?: number; label?: string }) {
  const reduce = useReducedMotion();
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90 shrink-0" role="img" aria-label={label}>
      {rings.map((g, i) => {
        const r = size / 2 - stroke / 2 - i * (stroke + gap);
        const c = 2 * Math.PI * r;
        const col = TONE[g.tone];
        const v = Math.max(0, Math.min(1.999, g.value));
        return (
          <g key={i}>
            <circle cx={size / 2} cy={size / 2} r={r} stroke={alpha(col, 0.2)} strokeWidth={stroke} fill="none" />
            {v > 0 && <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={stroke} fill="none" strokeLinecap="round"
              strokeDasharray={c} initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - Math.min(1, v)) }}
              transition={reduce ? { duration: 0 } : { duration: 1.2, delay: 0.1 + i * 0.12, ease: [0.16, 1, 0.3, 1] }} />}
            {v > 1 && <motion.circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={stroke} fill="none" strokeLinecap="round"
              strokeDasharray={c} initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - (v - 1)) }}
              style={{ filter: 'drop-shadow(0 0 2px rgba(0,0,0,0.8))' }}
              transition={reduce ? { duration: 0 } : { duration: 1, delay: 1.2 + i * 0.12, ease: [0.16, 1, 0.3, 1] }} />}
          </g>
        );
      })}
    </svg>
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
            className="display tnum w-full bg-transparent text-center text-[76px] leading-[0.95] text-chalk outline-none sm:text-[88px]"
          />
          {unit && <span className="label mt-1">{unit}</span>}
        </label>
        <div className="mt-2 flex gap-3">
          <button type="button" className="grid h-11 w-11 sm:h-12 sm:w-12 place-items-center rounded-full pill-glass text-ash press hover:text-chalk" onClick={() => onChange(clamp(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}><Icon name="minus" size={18} weight="regular" /></button>
          <button type="button" className="grid h-11 w-11 sm:h-12 sm:w-12 place-items-center rounded-full pill-glass text-ash press hover:text-chalk" onClick={() => onChange(clamp(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}><Icon name="plus" size={18} weight="regular" /></button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-1" role="group" aria-label={label}>
      <button type="button" className={`grid shrink-0 place-items-center rounded-full pill-glass text-ash press hover:text-chalk ${big ? 'h-14 w-14' : 'h-11 w-11'}`} onClick={() => onChange(clamp(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}>
        <Icon name="minus" size={big ? 22 : 18} />
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center">
        <input
          inputMode="decimal" value={value} aria-label={label}
          onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); if (!Number.isNaN(n)) onChange(clamp(n)); }}
          onFocus={(e) => e.currentTarget.select()}
          className={`display tnum w-full bg-transparent text-center text-chalk outline-none ${big ? 'text-[84px] leading-[0.9]' : 'min-h-[44px] text-[40px] leading-none'}`}
        />
        {unit && <span className="label -mt-0.5">{unit}</span>}
      </label>
      <button type="button" className={`grid shrink-0 place-items-center rounded-full pill-glass text-ash press hover:text-chalk ${big ? 'h-14 w-14' : 'h-11 w-11'}`} onClick={() => onChange(clamp(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}>
        <Icon name="plus" size={big ? 22 : 18} />
      </button>
    </div>
  );
}

export function Toggle({ checked, onChange, label, detail, icon }: { checked: boolean; onChange: (v: boolean) => void; label: string; detail?: string; icon?: IconName }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="press-row group flex min-h-[64px] w-full items-center justify-between gap-4 py-2 text-left">
      <span className="flex items-center gap-3">
        {icon && <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[8px] bg-steel text-chalk"><Icon name={icon} size={17} weight="fill" /></span>}
        <span>
          <span className="block text-[16px] font-medium">{label}</span>
          {detail && <span className="block text-[13.5px] leading-snug text-smoke">{detail}</span>}
        </span>
      </span>
      <span className={`relative h-[30px] w-[52px] shrink-0 rounded-full transition-colors duration-300 ${checked ? 'bg-accent' : 'bg-steel'}`}>
        <span className={`toggle-knob absolute top-[2px] h-[26px] w-[26px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.35)] ${checked ? 'left-[24px]' : 'left-[2px]'}`} />
      </span>
    </button>
  );
}

/** Modal dialog: focuses itself, traps Tab, Esc closes, restores focus. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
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
    window.addEventListener('keydown', k);
    return () => { window.removeEventListener('keydown', k); prev?.focus?.(); };
  }, [open, onClose]);
  // drawn into <body>, so it always sits above the tab bar and session bar (a page transform would trap it below them)
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center">
          <motion.div className="absolute inset-0 bg-[#0A0C1E]/75" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: tween(dur.m, 'decel') }} exit={{ opacity: 0, transition: tween(dur.s, 'accel') }} onClick={onClose} />
          <motion.div
            ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
            initial={reduce ? { opacity: 0 } : { y: 48, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={reduce ? { opacity: 0 } : { y: 48, opacity: 0 }}
            transition={reduce ? tween(dur.s) : spring.soft}
            className="relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-[28px] bg-[#1B1F3B] p-6 pb-[calc(24px+var(--safe-b))] shadow-float outline-none sm:rounded-[22px]"
          >
            <div className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-white/15 sm:hidden" />
            <div className="mb-5 flex items-start justify-between gap-4">
              <h2 className="display text-[24px]">{title}</h2>
              <button type="button" onClick={onClose} className="-mr-2 -mt-1 grid h-11 w-11 place-items-center rounded-full text-ash" aria-label="Close">
                <span className="grid h-[30px] w-[30px] place-items-center rounded-full bg-steel"><Icon name="close" size={15} weight="bold" /></span>
              </button>
            </div>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Stat({ label, value, unit, className = '' }: { label: string; value: ReactNode; unit?: string; className?: string }) {
  return (
    <div className={className}>
      <p className="label">{label}</p>
      <p className="mt-1 flex items-baseline gap-1"><span className="display text-[30px] leading-none text-chalk">{value}</span>{unit && <span className="text-sm text-smoke">{unit}</span>}</p>
    </div>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton rounded-[14px] bg-white/[0.04] ${className}`} aria-hidden="true" />;
}

export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="grid place-items-center px-6 py-12 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-full text-smoke shadow-lit"><Icon name={icon} size={24} weight="light" /></span>
      <p className="display mt-5 text-[30px]">{title}</p>
      <p className="mt-2 max-w-xs text-ash">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </Card>
  );
}
