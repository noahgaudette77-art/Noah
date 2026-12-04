// THE COLD OPEN (DESIGN.md section 8): black; the lamp comes on over the wall; the name, then today's session;
// a blade cut opens the app. Styles and the picture: src/coldopen/coldopen.css.
//
//   full     the first open of the day. A gate (the tap unlocks sound), then: the lamp at 0, the name at 0.9 s,
//            the day and the session at 1.5 s with the narrator, the cut at 2.3 s. Under 3 s from the tap.
//   short    later opens: the wordmark on soot for a beat, then the same cut. No gate, no narrator. Under 1.2 s.
//   reduced  a still, then a 160 ms dissolve: no flicker, no slide.
//
// A tap at any point skips: the cut still plays, in 260 ms. The line goes through the slash of the name, so the
// mark's own stroke is the blade; the overlay is two copies of one scene, clipped along that line, and they part.
// The app is live under the overlay the whole time (nothing waits for the intro) and takes taps the moment the
// halves start to move. onDone(true) only when the full version was begun.
import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Button } from '../components/ui';
import { META, dayByKey } from '../data/program';
import { unlockAudio } from '../lib/audio';
import { sound } from '../lib/sound';
import { narrate, prefetch } from '../lib/vibe';
import { diffDays, fmtLong, todayISO } from '../logic/dates';
import { dayNumber, suggestedKey } from '../logic/motivation';
import { featuredDay } from '../logic/schedule';
import { getState } from '../logic/store';
import { haptic } from '../motion/haptics';
import { CUT_ANGLE, ms } from '../motion/tokens';
import './coldopen.css';

type Phase = 'gate' | 'play' | 'cut';
type Speed = 'slow' | 'fast';

/** When each thing begins, in ms from the tap (durations and curves are the tokens; these are only the onsets). */
const AT = { name: ms.cinematic, bill: ms.cinematic + ms.slow + 100, cut: 2300 } as const;
/** the short version holds the mark this long before the cut */
const BEAT = ms.slow;
/** the still of the reduced version: long enough to read, in ms (full, short) */
const STILL = { full: 1200, short: 300 } as const;
/** the cut: the line, then the halves (slow), or both at once inside `base` (fast, a skip) */
const CUT: Record<Speed, { part: number; total: number }> = {
  slow: { part: ms.fast, total: ms.fast + ms.slow },
  fast: { part: 0, total: ms.base },
};
const RAD = (CUT_ANGLE * Math.PI) / 180;
const BASE = import.meta.env.BASE_URL;

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(todayISO(), last) >= 2 ? 'missed' : 'open';
}

/** Today's line: the day and the session the app opens on, in the words Today uses. Never throws. */
function billing(): { day: string; title: string } {
  try {
    const d = todayISO();
    const fd = featuredDay(d);
    const key = fd.started ? suggestedKey(getState().sessions, d) : fd.plan.key;
    const plan = dayByKey(key);
    return { day: fd.started ? `Day ${dayNumber(d)}` : `Starts ${fmtLong(META.startDate)}`, title: plan.title };
  } catch {
    return { day: 'Today', title: '' };
  }
}

/** The slash of the name: the cut, 2 px, at the blade's angle (the same drawing as Brand.tsx's Wordmark). */
const Slash = () => <span className="co-slash" data-co-slash=""><i><i /></i></span>;

/** One side's picture. It is drawn twice (once per half), so nothing in here holds state. */
function Scene({ mode, bill, art }: { mode: 'full' | 'short'; bill: { day: string; title: string }; art: boolean }) {
  const id = `co${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <>
      {mode === 'full' && (
        <>
          <div className="co-room">
            <i className="co-wall" style={art ? { backgroundImage: `url(${BASE}assets/iron/wall-concrete-albedo.webp)` } : undefined} />
            <div className="co-lamp-light">
              <i className="co-lamp-cone" />
              <i className="co-dust" style={art ? { backgroundImage: `url(${BASE}assets/iron/dust.webp)` } : undefined} />
            </div>
          </div>
          <div className="co-fix">
            <div className="co-lamp-light"><i className="co-lamp-halo" /></div>
            {/* the pendant Today hangs, in the same place */}
            <div className="co-lamp">
              <span className="co-lamp-cord" />
              <svg className="co-lamp-shade" viewBox="0 0 64 40" fill="none">
                <defs>
                  <radialGradient id={id} cx="32" cy="32.4" r="29.5" gradientUnits="userSpaceOnUse" gradientTransform="translate(0 27.46) scale(1 0.1525)">
                    <stop offset="0" stopColor="#FFFAF0" />
                    <stop offset="0.2" stopColor="#FFD45A" />
                    <stop offset="0.62" stopColor="#FF9A2E" />
                    <stop offset="1" stopColor="#9A3D14" />
                  </radialGradient>
                </defs>
                <path d="M29.75 0h4.5v6.5h-4.5z" fill="#2A2622" />
                <path d="M27.25 6.5h9.5l1.75 4h-13z" fill="#1A1714" />
                <path d="M27.25 6.5h9.5" stroke="#EEE9DE" strokeOpacity="0.16" />
                <path d="M25.5 10.5C24.6 19.5 11.2 23.4 2.5 31.9h59C52.8 23.4 39.4 19.5 38.5 10.5z" fill="#0D0B09" />
                <path d="M25.5 10.5C24.6 19.5 11.2 23.4 2.5 31.9M38.5 10.5C39.4 19.5 52.8 23.4 61.5 31.9" stroke="#EEE9DE" strokeOpacity="0.1" />
                <ellipse cx="32" cy="31.9" rx="29.5" ry="4.5" fill={`url(#${id})`} />
                <path d="M2.5 31.9A29.5 4.5 0 0 0 61.5 31.9" stroke="#EEE9DE" strokeOpacity="0.78" />
              </svg>
            </div>
          </div>
          <div className="co-stack">
            <p className="co-name co-clip t-display-2"><span className="co-rise" data-co-name="">N<Slash />G12</span></p>
            <p className="co-room-name co-clip"><span className="co-rise">Iron Room</span></p>
            {bill.title && (
              <>
                <p className="co-day co-clip t-label"><span className="co-rise">{bill.day}</span></p>
                <p className="co-title co-clip t-display-1"><span className="co-rise">{bill.title}</span></p>
              </>
            )}
          </div>
        </>
      )}
      <div className="co-mid">
        <span className="co-mark" data-co-mark="">
          <span className="co-mark-a">N<Slash />G12</span>
          <span className="co-mark-b">Iron Room</span>
        </span>
      </div>
      <span className="co-blade"><i /></span>
    </>
  );
}

export function CutOpen({ mode, reduce, onDone, quiet = false, replay = false }: {
  mode: 'full' | 'short';
  reduce: boolean;
  onDone: (full: boolean) => void;
  /** no sound at all (the classic vibe's replay) */
  quiet?: boolean;
  /** opened from inside the app (Settings > Replay intro): the dark comes down over the page */
  replay?: boolean;
}) {
  const [phase, setPhase] = useState<Phase>(mode === 'full' ? 'gate' : 'play');
  const [cut, setCut] = useState<Speed | null>(null);
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(false);
  // The wall's texture is not part of the first screen (the gate is black): it is asked for once the page is idle,
  // or the moment the lamp comes on, so it never competes with the app's own code for the connection.
  const [art, setArt] = useState(false);
  useEffect(() => {
    if (mode !== 'full') return;
    const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const t = window.setTimeout(() => (idle ? idle(() => setArt(true), { timeout: 1500 }) : setArt(true)), 600);
    return () => clearTimeout(t);
  }, [mode]);
  const [bill] = useState(billing);
  const root = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const state = useRef<{ phase: Phase; finished: boolean; full: boolean; from: HTMLElement | null }>({ phase, finished: false, full: false, from: null });
  const later = (t: number, f: () => void) => { timers.current.push(window.setTimeout(f, t)); };
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  // the app under the overlay is live but out of reach until the halves part
  const shell = () => document.querySelector<HTMLElement>('[data-shell]');
  const release = () => { shell()?.removeAttribute('inert'); };

  const finish = (full: boolean) => {
    if (state.current.finished) return;
    state.current.finished = true;
    clear();
    release();
    // focus goes on to the page, if the overlay held it (a key, or a tap on one of its controls): back to the
    // control that opened the intro, or to the page's title
    const held = !!root.current && root.current.contains(document.activeElement);
    onDone(full);
    if (held) {
      const back = state.current.from;
      if (back && back.isConnected) { back.focus({ preventScroll: true }); return; }
      const to = document.querySelector<HTMLElement>('#main h1') ?? document.getElementById('main');
      if (to) {
        if (!to.hasAttribute('tabindex')) {
          to.setAttribute('tabindex', '-1');
          to.addEventListener('blur', () => to.removeAttribute('tabindex'), { once: true });
        }
        to.focus({ preventScroll: true });
      }
    }
  };

  /** Where the line goes: through the slash that is on screen (the name's once the lamp is on, the mark's before). */
  const measure = (from: Phase) => {
    const el = root.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const w = box.width, h = box.height;
    let cx = w / 2, cy = h / 2;
    const host = el.querySelector<HTMLElement>(mode === 'full' && from === 'play' ? '[data-co-name]' : '[data-co-mark]');
    const slash = host?.querySelector<HTMLElement>('[data-co-slash]');
    if (host && slash) {
      const r = slash.getBoundingClientRect();
      // the name may still be rising: take its transform back out
      const t = getComputedStyle(host).transform;
      const lift = t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0;
      cx = r.left + r.width / 2 - box.left;
      cy = r.top + r.height / 2 - lift - box.top;
    }
    const tan = Math.tan(RAD), cos = Math.cos(RAD), sin = Math.sin(RAD);
    // far enough for the wider side to clear the screen with its glow; both sides travel the same
    const far = Math.max(cx + cy * tan, w - cx + (h - cy) * tan) / cos + 56;
    const slip = h * 0.035;
    const set = (k: string, v: number) => el.style.setProperty(k, `${v.toFixed(2)}px`);
    set('--co-cx', cx); set('--co-cy', cy);
    // where the line sits along the masks' gradient (its axis is square to the line, through the middle of the box)
    set('--co-t', (cx - w / 2) * cos + (cy - h / 2) * sin + (w * cos + h * sin) / 2);
    set('--co-up', cy / cos + 48); set('--co-down', (h - cy) / cos + 48);
    set('--co-dx', far * cos); set('--co-dy', far * sin);
    set('--co-sx', slip * sin); set('--co-sy', slip * cos);
  };

  /** The cut: the line, then the halves. `full` is what onDone is told. */
  const strike = (speed: Speed, full: boolean) => {
    if (state.current.phase === 'cut') return;
    clear();
    ambient.hold(false);
    if (reduce) { dissolve(full); return; }
    measure(state.current.phase);
    state.current.phase = 'cut';
    state.current.full = full;
    setPhase('cut');
    setCut(speed);
    if (!quiet) sound('slash', { gain: speed === 'fast' ? 0.7 : 1 });
    // a buzz before any touch is refused by the browser: only after one
    if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive !== false) haptic('heavy');
    later(CUT[speed].part, () => { release(); setOpen(true); ambient.pulse('surge'); });
    later(CUT[speed].total, () => finish(full));
  };

  /** Less motion: the overlay dissolves in `fast`. */
  const dissolve = (full: boolean) => {
    state.current.phase = 'cut';
    state.current.full = full;
    setPhase('cut');
    release();
    setOpen(true);
    const a = root.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: ms.fast, easing: 'linear', fill: 'forwards' });
    if (a) a.finished.then(() => finish(full), () => finish(full)); else finish(full);
    later(ms.fast + 120, () => finish(full));
  };

  const begin = () => {
    if (state.current.phase !== 'gate') return;
    unlockAudio();
    state.current.phase = 'play';
    setPhase('play');
    ambient.hold(false);
    setArt(true);
    setLit(true);
    if (!quiet) sound('lamp-on');
    haptic('light');
    if (reduce) {
      later(400, () => narrate(lineGroup(), { gap: 0 }));
      later(STILL.full, () => strike('slow', true));
      return;
    }
    later(AT.bill, () => narrate(lineGroup(), { gap: 0 }));
    later(AT.cut, () => strike('slow', true));
  };

  useLayoutEffect(() => {
    // opened from inside the app: the overlay takes the focus, and gives it back at the end
    const at = document.activeElement;
    if (at instanceof HTMLElement && at !== document.body && !root.current?.contains(at)) { state.current.from = at; root.current?.focus({ preventScroll: true }); }
    shell()?.setAttribute('inert', '');
    // the gate is opaque and waits for a tap: the wall behind it draws nothing until the lamp comes on
    if (phase === 'gate') ambient.hold(true);
    measure(phase);
    const on = () => { if (state.current.phase !== 'cut') measure(state.current.phase); };
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); ambient.hold(false); release(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode === 'full') prefetch(['lamp-on', 'slash', 'open-0']);
    // later opens run on their own: the mark for a beat, then the cut
    if (mode === 'short') later(reduce ? STILL.short : BEAT, () => strike('slow', false));
    // Escape skips; Enter and Space do what a tap does (the two buttons of the gate answer for themselves)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skip();
      else if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof Element && e.target.closest('button'))) { e.preventDefault(); tap(); }
    };
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('keydown', key); clear(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Skip: from the gate it does not count as today's intro; once begun it does. A tap on the cut itself changes nothing. */
  const skip = () => {
    const p = state.current.phase;
    if (p === 'gate') strike('fast', false);
    else if (p === 'play') strike('fast', mode === 'full');
  };
  const tap = () => { if (state.current.phase === 'gate') begin(); else skip(); };

  const vars = { '--co-at-name': `${AT.name}ms`, '--co-at-bill': `${AT.bill}ms` } as CSSProperties;
  return (
    <div ref={root} className="co" role="presentation" tabIndex={-1} onClick={tap} style={vars}
      data-mode={mode} data-phase={phase} data-cut={cut ?? undefined} data-lit={lit ? '' : undefined}
      data-open={open ? '' : undefined} data-reduce={reduce ? '' : undefined} data-replay={replay ? '' : undefined}>
      <div className="co-half co-half-a" aria-hidden="true"><Scene mode={mode} bill={bill} art={art} /></div>
      <div className="co-half co-half-b" aria-hidden="true"><Scene mode={mode} bill={bill} art={art} /></div>
      {mode === 'full' && (
        <div className="co-ui">
          <Button variant="quiet" size="sm" className="co-begin" data-quiet="" tabIndex={phase === 'gate' ? 0 : -1}>Tap to begin</Button>
          <Button variant="quiet" size="sm" className="co-skip" tabIndex={phase === 'gate' ? 0 : -1}
            onClick={(e) => { e.stopPropagation(); skip(); }}>Skip</Button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {phase === 'gate' ? 'N/G12 Iron Room.' : mode === 'full' && bill.title ? `${bill.day}. ${bill.title}.` : ''}
      </p>
    </div>
  );
}
