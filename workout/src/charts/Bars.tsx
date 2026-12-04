// A week (or more) read without an axis: bars rising from the baseline, each with its value printed above it,
// zero days still printed, and today marked by a full-height band of lamp light behind an unchanged bar.
// It rises in once a session (scaleY from the baseline, 40 ms apart) and scrubs like the line chart.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { firstReveal, onScreen } from '../motion/Odometer';
import { STAGGER_MAX, STAGGER_STEP, ms, reducedMotion } from '../motion/tokens';
import { labelStride, monoWidth, useWidth } from './scale';
import { useScrub } from './scrub';
import { useOnStage } from '../motion/route';
import './charts.css';

export interface Bar {
  /** under the bar: "M", "Mon", "14" */
  label: string;
  value: number;
  /** printed above the bar; the default is the value through `format` */
  text?: string;
  /** what the scrub tag and screen readers call this bar, e.g. "Mon, Dec 14"; the default is `label` */
  name?: string;
}
export interface BarsProps {
  /** stable name: the arrival is remembered under it */
  id: string;
  /** accessible name, e.g. "Volume this week" */
  label: string;
  bars: Bar[];
  /** index of today's column: it gets the band of light */
  today?: number;
  /** the plot's height in px (the day labels sit under it) */
  height?: number;
  format?: (v: number) => string;
  unit?: string;
  onScrub?: (index: number | null) => void;
  className?: string;
}

const LANE = 26;  // above the tallest value: the scrub tag rides here
const VALUE = 19; // the printed value above a bar
const TAG_PAD = 7;

export function Bars({ id, label, bars, today, height = 168, format, unit = '', onScrub, className = '' }: BarsProps) {
  const fmt = format ?? ((v: number) => String(Math.round(v * 10) / 10));
  const [root, W] = useWidth<HTMLDivElement>();
  const [cw, setCw] = useState(7.2);
  useLayoutEffect(() => { if (root.current) { const w = monoWidth(root.current); if (Math.abs(w - cw) > 0.05) setCw(w); } });
  const n = bars.length;
  const col = n ? W / n : 0;
  const max = Math.max(0, ...bars.map((b) => b.value));
  const room = height - LANE - VALUE;
  const text = (b: Bar) => b.text ?? fmt(b.value);

  // arrival: once a session, and only if it is on screen when it mounts
  const [arriving, setArriving] = useState(false);
  const decided = useRef(false);
  const onStage = useOnStage();
  useLayoutEffect(() => {
    if (decided.current || !onStage || !W || !root.current) return;
    decided.current = true;
    if (firstReveal(id) && !reducedMotion() && onScreen(root.current)) setArriving(true);
  }, [W, id, onStage]);

  useEffect(() => {
    if (!arriving) return;
    const t = setTimeout(() => setArriving(false), STAGGER_MAX * STAGGER_STEP * 1000 + ms.slow + ms.base + 80);
    return () => clearTimeout(t);
  }, [arriving]);

  const order = bars.map((_, i) => i);
  const { hit, sel, byKey, handlers } = useScrub<HTMLDivElement>({
    order, onScrub,
    indexAt: (clientX, el) => (n ? Math.min(n - 1, Math.max(0, Math.floor((clientX - el.getBoundingClientRect().left) / (col || 1)))) : null),
  });

  // values are printed above every bar when the columns can hold them; on a crowded chart only the peak and today
  const fitsAll = col > 0 && bars.every((b) => text(b).length * cw <= col - 2);
  const peak = bars.reduce((m, b, i) => (b.value > bars[m].value ? i : m), 0);
  const printed = (i: number) => fitsAll || i === peak || i === today || i === sel;
  const stride = col > 0 ? labelStride(bars.map((b, i) => { const w = b.label.length * cw; const c = (i + 0.5) * col; return [c - w / 2, c + w / 2] as const; }), 4) : 1;

  // day labels at a regular stride; today always carries its own, and its neighbours give way to it
  const dayShown = (i: number) => i === today || (i % stride === 0 && (today == null || today % stride === 0 || Math.abs(i - today) >= stride));

  const on = sel != null ? bars[sel] : null;
  const tagText = on ? `${on.name ?? on.label} ${text(on)}${unit ? ` ${unit}` : ''}` : '';
  const tw = tagText.length * cw + TAG_PAD * 2;
  const tagX = sel != null ? Math.min(Math.max(0, (sel + 0.5) * col - tw / 2), Math.max(0, W - tw)) : 0;

  return (
    <div ref={root} className={`bars ${className}`} role="group" aria-label={label} data-arrive={arriving ? '' : undefined} data-scrub={sel != null ? '' : undefined}>
      <ul className="sr-only">{bars.map((b, i) => <li key={i}>{b.name ?? b.label}: {text(b)}{unit ? ` ${unit}` : ''}{i === today ? ', today' : ''}</li>)}</ul>
      {today != null && today >= 0 && today < n && <span className="bars-band" aria-hidden="true" style={{ left: `${(today / n) * 100}%`, width: `${100 / n}%` }} />}
      <div ref={hit} className="bars-plot" style={{ height }} {...(n ? { tabIndex: 0, role: 'application', 'aria-label': `${label}. Arrow keys step through the bars.` } : {})} {...handlers}>
        {bars.map((b, i) => {
          const h = max > 0 ? (b.value / max) * room : 0;
          const zero = !(b.value > 0);
          return (
            <div key={i} className={`bars-col${i === sel ? ' is-on' : ''}`} aria-hidden="true" style={{ '--i': Math.min(i, STAGGER_MAX) } as CSSProperties}>
              <span className="bars-hair" style={{ top: LANE - 4 }} />
              <span className={`bars-bar${zero ? ' is-zero' : ''}`} style={{ height: zero ? 2 : room, transform: zero ? undefined : `scaleY(${(h / room).toFixed(4)})` }} />
              {printed(i) && <span className={`bars-val t-data-s${zero ? ' is-zero' : ''}`} style={{ transform: `translateY(${-(Math.max(h, 2) + 4).toFixed(1)}px)` }}>{text(b)}</span>}
            </div>
          );
        })}
        <span className="bars-tag t-data-s" aria-hidden="true" style={{ transform: `translate3d(${tagX.toFixed(1)}px, 0, 0)` }}>{tagText}</span>
      </div>
      <div className="bars-base" aria-hidden="true" />
      <div className="bars-axis t-data-s" aria-hidden="true">
        {bars.map((b, i) => <span key={i} className={`bars-day${i === today ? ' is-today' : ''}`}>{dayShown(i) ? b.label : ''}</span>)}
      </div>
      <p className="sr-only" aria-live="polite">{byKey && on ? tagText : ''}</p>
    </div>
  );
}
