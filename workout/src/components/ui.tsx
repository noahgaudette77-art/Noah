// The component set (DESIGN.md section 4): one of each. Surfaces and type come from the classes in
// src/styles/index.css (.plate, .control, .lamp, .doc, .t-*); timings come from src/motion/tokens.ts.
import { motion, useReducedMotion } from 'framer-motion';
import { type ButtonHTMLAttributes, Children, type ReactNode, createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { Icon, type IconName } from './Icon';
import { cssEase, ms, tween } from '../motion/tokens';

/** `ghost` and `danger` are the older names for `quiet` and `destructive`. */
type Variant = 'primary' | 'secondary' | 'quiet' | 'destructive' | 'ghost' | 'danger';
/** 64 (the thumb bar), 52 (default), 44 (compact). `xl` is the older name for `lg`. */
type Size = 'sm' | 'md' | 'lg' | 'xl';
const VARIANT: Record<Variant, string> = {
  primary: 'lamp', secondary: 'btn-secondary', quiet: 'btn-quiet', ghost: 'btn-quiet', destructive: 'btn-destructive', danger: 'btn-destructive',
};
const SIZE: Record<Size, string> = { sm: 'btn-sm', md: '', lg: 'btn-lg', xl: 'btn-lg' };

/**
 * One button. `primary` is lit (one per screen), `secondary` is iron, `quiet` is underlined bone text,
 * `destructive` is a blood outline that fills when `confirm` is set (the last step of a destructive flow).
 * `breathe` lets the primary's halo breathe: use it on the screen's one action.
 */
export function Button({ variant = 'secondary', icon, children, className = '', size = 'md', confirm = false, breathe = false, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; icon?: IconName; size?: Size; confirm?: boolean; breathe?: boolean }) {
  const lit = variant === 'primary';
  const destructive = variant === 'destructive' || variant === 'danger';
  return (
    <button type="button" className={`btn ${SIZE[size]} ${VARIANT[variant]} ${lit && breathe ? 'lamp-breathe' : ''} ${destructive && confirm ? 'is-confirm' : ''} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={size === 'sm' ? 18 : size === 'md' ? 20 : 22} weight="bold" />}
      {labelled(children)}
    </button>
  );
}
/** Runs of text become one `.btn-label` (the quiet variant underlines it); icons and other elements pass through. */
function labelled(children: ReactNode) {
  const out: ReactNode[] = [];
  let text = '';
  const flush = () => { if (text) out.push(<span key={`t${out.length}`} className="btn-label">{text}</span>); text = ''; };
  Children.toArray(children).forEach((c) => { if (typeof c === 'string' || typeof c === 'number') text += c; else { flush(); out.push(c); } });
  flush();
  return out;
}

/** A plate: the level 1 surface. `raised` is level 2 (iron), for a tile that sits on a plate or a sheet. */
export function Card({ children, className = '', as: As = 'section', raised }: { children: ReactNode; className?: string; as?: 'section' | 'div' | 'article'; raised?: boolean }) {
  return <As className={`${raised ? 'control' : 'plate'} ${className}`}>{children}</As>;
}

export function Label({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={`t-label ${className}`}>{children}</p>;
}

/** Numerals in the display face with fixed digit slots, so counting timers never jitter. */
export function Num({ value, className = '', slot = 0.56 }: { value: string | number; className?: string; slot?: number }) {
  const s = String(value);
  return (
    <span className={`serif-num inline-flex items-baseline ${className}`}>
      <span className="sr-only">{s}</span>
      {s.split('').map((c, i) => (
        <span key={i} aria-hidden="true" className="inline-block text-center" style={/\d/.test(c) ? { width: `${slot}em` } : undefined}>{c}</span>
      ))}
    </span>
  );
}

type Tone = 'amber' | 'bone' | 'ember' | 'chalk' | 'rim' | 'sunset' | 'yellow' | 'teal' | 'pink' | 'coral' | 'move' | 'habit' | 'streak';
/**
 * The ring: one primitive. A 6 px stroke with round caps over a track of bone at 12%. Amber when `live`
 * (a running clock, today), bone when idle. `tone` and `stroke` are older props: `tone="ember"` means live,
 * every other tone is idle, and the stroke is always 6.
 */
export function Ring({ value, size = 56, children, label, tone, live }:
  { value: number; size?: number; stroke?: number; children?: ReactNode; label?: string; tone?: Tone; live?: boolean; glow?: boolean }) {
  const reduce = useReducedMotion();
  const sw = 6;
  const r = (size - sw) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const lit = live ?? (tone === 'ember' || tone === 'amber' || tone === 'yellow');
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role={label ? 'img' : undefined} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(238 233 222 / 0.12)" strokeWidth={sw} fill="none" />
        <motion.circle
          cx={size / 2} cy={size / 2} r={r} stroke={lit ? 'var(--amber)' : 'var(--bone)'} strokeWidth={sw} fill="none" strokeLinecap="round"
          strokeDasharray={c} initial={reduce ? false : { strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - v), opacity: v > 0 ? 1 : 0 }}
          transition={reduce ? { duration: 0 } : tween('cinematic', 'weight')}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">{children}</div>
    </div>
  );
}

/** A numeral over its unit, with minus and plus on either side: 56 px at `xl` (mid-set), 44 px otherwise. */
export function Stepper({ value, onChange, step, min = 0, max = 999, unit, label, size = 'md' }:
  { value: number; onChange: (v: number) => void; step: number; min?: number; max?: number; unit?: string; label: string; size?: 'md' | 'xl' }) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const big = size === 'xl';
  // the number kicks in the direction it changed (up for plus, down for minus), like a counter wheel advancing
  const box = useRef<HTMLDivElement>(null);
  const last = useRef(value);
  useEffect(() => {
    const d = Math.sign(value - last.current); last.current = value;
    const input = box.current?.querySelector('input');
    if (!d || !input || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    input.animate([{ transform: `translateY(${d * -14}px)`, opacity: 0.25 }, { transform: 'translateY(0)', opacity: 1 }], { duration: ms.base, easing: cssEase('weight') });
  }, [value]);
  const key = `press control grid shrink-0 place-items-center rounded-full text-concrete ${big ? 'h-14 w-14' : 'h-11 w-11'}`;
  return (
    <div ref={box} className={`flex items-center justify-between ${big ? 'gap-2' : 'gap-1'}`} role="group" aria-label={label}>
      <button type="button" className={key} onClick={() => onChange(clamp(+(value - step).toFixed(2)))} aria-label={`Decrease ${label}`}>
        <Icon name="minus" size={big ? 22 : 18} />
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center">
        <input
          inputMode="decimal" value={value} aria-label={label}
          onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); if (!Number.isNaN(n)) onChange(clamp(n)); }}
          onFocus={(e) => e.currentTarget.select()}
          className={`w-full bg-transparent p-0 text-center text-bone caret-amber outline-none ${big ? 't-numeral-1 h-[0.92em]' : 't-numeral-2 h-11'}`}
        />
        {unit && <span className={`t-label ${big ? 'mt-1' : ''}`}>{unit}</span>}
      </label>
      <button type="button" className={key} onClick={() => onChange(clamp(+(value + step).toFixed(2)))} aria-label={`Increase ${label}`}>
        <Icon name="plus" size={big ? 22 : 18} />
      </button>
    </div>
  );
}

/**
 * A switch row. 52 by 32: off is iron with a concrete knob; on is steel with a bone knob. A `master` switch (one that
 * turns a whole group on, like Sound or the living wall) is lit when it is on: amber with an ink knob. Amber is light,
 * so a column of switches never glows, and never outshines its master (DESIGN.md section 4 and rule 1). The colour,
 * the knob's travel and its size change together in one `instant` move (src/styles/index.css, .toggle).
 */
export function Toggle({ checked, onChange, label, detail, icon, master = false }: { checked: boolean; onChange: (v: boolean) => void; label: string; detail?: string; icon?: IconName; master?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="press-row flex min-h-[64px] w-full items-center justify-between gap-4 py-2 text-left">
      <span className="flex min-w-0 items-center gap-3">
        {icon && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-s bg-iron text-concrete shadow-lit"><Icon name={icon} size={18} weight="fill" /></span>}
        <span className="min-w-0">
          <span className="block text-[16px] font-medium">{label}</span>
          {detail && <span className="t-body-2 block text-dim">{detail}</span>}
        </span>
      </span>
      <span className={master ? 'toggle is-master' : 'toggle'}><span className="toggle-knob" /></span>
    </button>
  );
}

// The sheet lives in ./Sheet (drag to dismiss, rubber-banding, focus trap); it is re-exported here for older imports.
export { Sheet, type SheetProps } from './Sheet';

// Stat tiles in one row share one numeral size: the smallest any of them needs.
const FitGroup = createContext<{ report: (id: object, fit: number) => void; drop: (id: object) => void } | null>(null);

/** Wrap sibling `Stat` tiles so their numerals shrink together (the row keeps one size). */
export function StatGroup({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  const el = useRef<HTMLDivElement>(null);
  const fits = useRef(new Map<object, number>());
  const api = useRef({
    report(id: object, fit: number) { fits.current.set(id, fit); el.current?.style.setProperty('--stat-fit', String(Math.min(1, ...fits.current.values()))); },
    drop(id: object) { fits.current.delete(id); },
  });
  return <FitGroup.Provider value={api.current}><div ref={el} className={className} {...rest}>{children}</div></FitGroup.Provider>;
}

/**
 * A stat tile: label, a `numeral-2` value, unit. One colour. The value scales down to fit its tile and never
 * truncates. If the value counts up, pass its final text as `sizer` so the size is settled before it moves.
 */
export function Stat({ label, value, unit, sizer, className = '' }: { label: string; value: ReactNode; unit?: string; sizer?: string; className?: string }) {
  const row = useRef<HTMLParagraphElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const group = useContext(FitGroup);
  const id = useRef({});
  useLayoutEffect(() => {
    const r = row.current, p = probe.current;
    if (!r || !p) return;
    const measure = () => {
      // the probe is the value (and unit) at full size, laid out off to the side: what it wants against what the tile has
      const want = p.offsetWidth, have = r.clientWidth;
      const fit = want > have && want > 0 ? Math.max(0.4, have / want) : 1;
      if (group) group.report(id.current, fit); else r.style.setProperty('--stat-fit', String(fit));
    };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(r); ro?.observe(p);
    void document.fonts?.ready.then(measure);
    const token = id.current;
    return () => { ro?.disconnect(); group?.drop(token); };
  }, [group, sizer]);
  return (
    <div className={`min-w-0 ${className}`}>
      <p className="t-label">{label}</p>
      <p ref={row} className="relative mt-1.5 flex items-baseline gap-1.5 whitespace-nowrap">
        {/* measured, never seen, and boxed at zero size so it cannot widen the page */}
        <span aria-hidden="true" className="pointer-events-none invisible absolute left-0 top-0 h-0 w-0 overflow-hidden">
          <span ref={probe} className="inline-flex items-baseline gap-1.5"><span className="t-numeral-2">{sizer ?? value}</span>{unit && <span className="t-label">{unit}</span>}</span>
        </span>
        <span className="t-numeral-2 text-bone" style={{ fontSize: 'calc(44px * var(--stat-fit, 1))' }}>{value}</span>
        {unit && <span className="t-label">{unit}</span>}
      </p>
    </div>
  );
}

/**
 * One set, in the one form (DESIGN.md section 2): figures in Martian Mono, units and the × in label style (Instrument
 * Sans 500, concrete). Load first, then reps:
 *   <SetText weight={35} reps={10} />                    35 lb × 10
 *   <SetText weight={35} each reps={10} />               35 lb each × 10     (a load per dumbbell)
 *   <SetText weight={35} reps="8–12" sets={4} />         35 lb × 8–12, 4 sets  (a prescription)
 *   <SetText reps={12} />                                12 reps             (no load)
 *   <SetText reps="10–15" sets={3} />                    Bodyweight × 10–15, 3 sets
 *   <SetText weight={30} reps={10} side />               30 lb × 10 each side
 * It sizes with the text around it. On bone stock (.doc) its units take the faded ink.
 */
export function SetText({ weight, reps, sets, each = false, side = false, className = '' }: {
  /** the load in lb; nothing (or 0) for a set without one */
  weight?: number | null;
  /** reps: a count, or a range already written ("8–12") */
  reps: number | string;
  /** a prescription's number of sets */
  sets?: number;
  /** the load is per dumbbell */
  each?: boolean;
  /** the reps are per side */
  side?: boolean;
  className?: string;
}) {
  const loaded = typeof weight === 'number' && weight > 0;
  const fig = (v: number | string) => <span className="set-fig">{typeof v === 'number' ? +v.toFixed(2) : v}</span>;
  const unit = (t: string) => <span className="set-unit">{t}</span>;
  return (
    <span className={`set-text ${className}`}>
      {loaded ? <>{fig(weight)} {unit(each ? 'lb each' : 'lb')} {unit('×')} {fig(reps)}</>
        : sets ? <>{unit('Bodyweight')} {unit('×')} {fig(reps)}</>
        : <>{fig(reps)} {unit('reps')}</>}
      {side ? <> {unit('each side')}</> : null}
      {sets ? <>{unit(',')} {fig(sets)} {unit(sets === 1 ? 'set' : 'sets')}</> : null}
    </span>
  );
}

/** Loading: a block one surface level up, with a sheen that sweeps across it. Size it with classes to match the real layout. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

/** Nothing here yet: one glyph, one line, one action, on a plate where the content will be. */
export function Empty({ icon, title, body, action }: { icon: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <Card className="p-5">
      <span className="grid h-12 w-12 place-items-center rounded-full text-concrete shadow-lit"><Icon name={icon} size={24} weight="regular" /></span>
      <p className="t-display-3 mt-5">{title}</p>
      <p className="t-body-2 mt-1.5 max-w-sm text-concrete">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}
