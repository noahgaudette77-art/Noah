// THE COLD OPEN (DESIGN.md section 8): black; the lamp comes on over the wall; the name, then today's session;
// a blade cut opens the app. Styles and the picture: src/coldopen/coldopen.css.
//
//   full     the first open of the day. A gate: the room with the lamp off (the wall barely there, the pendant
//            hanging dark, the name where it stays) and one quiet action under the thumb (the tap unlocks sound).
//            Then: the lamp at 0, the day and the session at 1.0 s with the narrator, the cut at 2.3 s. Under 3 s
//            from the tap. Skip is on screen from the gate until the cut.
//   short    later opens: the wordmark on soot for a beat, then the same cut. No gate, no narrator. Under 1.2 s.
//   reduced  the same gate; then a still, then a 160 ms dissolve: no flicker, no slide.
//
// A tap at any point skips: the cut still plays, in 260 ms. The line goes through the slash of the name, so the
// mark's own stroke is the blade; the overlay is two copies of one scene, clipped along that line, and they part.
// The lamp and the session's title are not divided. They are the lamp Today hangs and the title Today opens on
// (Today.tsx tags its own: data-co-lamp, data-co-title), and the cut carries each across as one thing on the View
// Transitions API: the lamp holds still, the title travels to its place, and no frame ever holds two of either.
// The app is live under the overlay the whole time (nothing waits for the intro) and takes taps once the halves have
// parted (the moment they start to move, where nothing is carried). onDone(true) only when the full version was begun.
import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Button } from '../components/ui';
import { META, dayByKey } from '../data/program';
import { unlockAudio } from '../lib/audio';
import { sound } from '../lib/sound';
import { today } from '../lib/today';
import { narrate, prefetch } from '../lib/vibe';
import { diffDays, fmtLong } from '../logic/dates';
import { dayNumber, planFor, storedPick } from '../logic/motivation';
import { featuredDay } from '../logic/schedule';
import { getState } from '../logic/store';
import { haptic } from '../motion/haptics';
import { BEAT_STEP, CUT_ANGLE, ms } from '../motion/tokens';
import './coldopen.css';

type Phase = 'gate' | 'play' | 'cut';
type Speed = 'slow' | 'fast';

/** When each thing begins, in ms from the tap (durations and curves are the tokens; these are only the onsets). The
 *  name is standing from the gate on: the day and the session follow the lamp by a beat. */
const AT = { bill: ms.cinematic + BEAT_STEP * 1000, cut: 2300 } as const;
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
const WALL = `${BASE}assets/iron/wall-concrete-albedo.webp`;
const DUST = `${BASE}assets/iron/dust.webp`;

/** What the cut carries rather than divides, and the view-transition-name each travels under (coldopen.css). Today's
 *  counterparts wear `data-co-lamp` and `data-co-title`; the intro's own wear `data-co-carry`. */
const CARRY = { lamp: 'co-lamp', title: 'co-title' } as const;
type Carried = keyof typeof CARRY;

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(today(), last) >= 2 ? 'missed' : 'open';
}

/** Today's line: the day and the session the app opens on, by Today's own rule (Today.tsx: a running session, else
 *  the pick made for the day, else the day's plan), so the title the cut carries is the title it lands on. Never throws. */
function billing(): { day: string; title: string } {
  try {
    const d = today();
    const fd = featuredDay(d);
    const { sessions, active } = getState();
    const mine = active && active.date === (fd.started ? d : META.startDate) ? active : null;
    const key = mine?.dayKey ?? storedPick(d) ?? (fd.started ? planFor(sessions, d).key : fd.plan.key);
    return { day: fd.started ? `Day ${dayNumber(d)}` : `Starts ${fmtLong(META.startDate)}`, title: dayByKey(key).title };
  } catch {
    return { day: 'Today', title: '' };
  }
}

/** The slash of the name: the cut, 2 px, at the blade's angle (the same drawing as Brand.tsx's Wordmark). */
const Slash = () => <span className="co-slash" data-co-slash=""><i><i /></i></span>;

/**
 * The pendant Today hangs (Today.tsx, Lamp): the same drawing in the same place, with its light on a switch. Off, it
 * is a silhouette against the dark wall: the cord, the cap, the shade's edges, the near rim. On, its mouth glows and
 * it throws Today's halo and cone. Lit, the two pictures are one (the lit rim is laid over the dark one at the
 * strength that sums to Today's 0.78).
 */
function Pendant() {
  const id = `co${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <div className="co-lamp" data-co-carry="lamp">
      <div className="co-lamp-light"><i className="co-lamp-cone" /><i className="co-lamp-halo" /></div>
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
        {/* off: the mouth is dark, and only its near rim catches what little light there is */}
        <ellipse cx="32" cy="31.9" rx="29.5" ry="4.5" fill="#0D0B09" />
        <path d="M2.5 31.9A29.5 4.5 0 0 0 61.5 31.9" stroke="#EEE9DE" strokeOpacity="0.22" />
        {/* on: lit from inside, and the near rim catches the light */}
        <g className="co-lamp-on">
          <ellipse cx="32" cy="31.9" rx="29.5" ry="4.5" fill={`url(#${id})`} />
          <path d="M2.5 31.9A29.5 4.5 0 0 0 61.5 31.9" stroke="#EEE9DE" strokeOpacity="0.72" />
        </g>
      </svg>
    </div>
  );
}

/** One side's picture. It is drawn twice (once per half), so nothing in here holds state. */
function Scene({ mode, bill, art }: { mode: 'full' | 'short'; bill: { day: string; title: string }; art: boolean }) {
  if (mode === 'short') {
    return (
      <>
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
  const wall = art ? { backgroundImage: `url(${WALL})` } : undefined;
  return (
    <>
      <i className="co-dark" style={wall} />
      <div className="co-room">
        <i className="co-wall" style={wall} />
        <div className="co-air"><i className="co-dust" style={art ? { backgroundImage: `url(${DUST})` } : undefined} /></div>
      </div>
      <div className="co-stack">
        <p className="co-name t-display-2" data-co-name="">N<Slash />G12</p>
        <p className="co-room-name">Iron Room</p>
        {bill.title && (
          <>
            <p className="co-day co-clip t-label"><span className="co-rise">{bill.day}</span></p>
            <p className="co-title co-clip t-display-1"><span className="co-rise"><span data-co-carry="title">{bill.title}</span></span></p>
          </>
        )}
      </div>
      <span className="co-blade"><i /></span>
      <Pendant />
    </>
  );
}

const seen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
};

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
  // The wall's texture is asked for once the first screen has painted, and shown only once it is decoded: the dark
  // wall then comes up the way eyes adjust, and never pops in. The lamp coming on asks for it at once.
  const [art, setArt] = useState(false);
  useEffect(() => {
    if (mode !== 'full') return;
    let live = true;
    const show = () => { if (live) setArt(true); };
    const load = () => {
      if (!live) return;
      const img = new Image();
      img.decoding = 'async';
      img.src = WALL;
      (img.decode ? img.decode() : Promise.reject()).then(show, () => { img.onload = show; img.onerror = show; if (img.complete) show(); });
    };
    const idle = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const t = window.setTimeout(() => (idle ? idle(load, { timeout: 600 }) : load()), 120);
    return () => { live = false; clearTimeout(t); };
  }, [mode]);
  const [bill] = useState(billing);
  const root = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const state = useRef<{ phase: Phase; finished: boolean; full: boolean; lit: boolean; from: HTMLElement | null }>({ phase, finished: false, full: false, lit: false, from: null });
  const later = (t: number, f: () => void) => { timers.current.push(window.setTimeout(f, t)); };
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  // the app under the overlay is live but out of reach until the halves part
  const shell = () => document.querySelector<HTMLElement>('[data-shell]');
  const release = () => { shell()?.removeAttribute('inert'); };

  // the elements wearing a view-transition-name for the exit, so that every way out takes the names off again
  const named = useRef<HTMLElement[]>([]);
  const wear = (el: HTMLElement, name: string) => { el.style.setProperty('view-transition-name', name); named.current.push(el); };
  const bare = () => {
    for (const el of named.current.splice(0)) {
      el.style.removeProperty('view-transition-name');
      if (!el.getAttribute('style')) el.removeAttribute('style');
    }
  };

  const finish = (full: boolean) => {
    if (state.current.finished) return;
    state.current.finished = true;
    clear();
    release();
    bare();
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

  /** Where the line goes: through the slash that is on screen (the name's in the full version, the mark's in the short). */
  const measure = () => {
    const el = root.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const w = box.width, h = box.height;
    let cx = w / 2, cy = h / 2;
    const slash = el.querySelector<HTMLElement>(`${mode === 'full' ? '[data-co-name]' : '[data-co-mark]'} [data-co-slash]`);
    if (slash) {
      const r = slash.getBoundingClientRect();
      cx = r.left + r.width / 2 - box.left;
      cy = r.top + r.height / 2 - box.top;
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

  /** The session's title is carried only once it is up: one still under the floor stays there. Caught rising, it is
   *  set at its place first, so it leaves from where it was going to stand. */
  const risen = (title: HTMLElement) => {
    if (!state.current.lit) return false;
    const rise = title.closest<HTMLElement>('.co-rise');
    const a = rise?.getAnimations?.()[0];
    if (!a) return !!rise && getComputedStyle(rise).transform === 'none';
    const t = a.effect?.getComputedTiming();
    if (t && Number(t.localTime ?? 0) < Number(t.delay ?? 0)) return false;
    a.finish();
    return true;
  };

  /** For the lamp and the title: the intro's own (the copy in the half on top, which is the one you see) and
   *  Today's, when Today is the page under the overlay and has both on screen. */
  const carried = (el: HTMLElement): [HTMLElement, HTMLElement, string][] => {
    const stage = document.querySelector('[data-route-stage]');
    if (!stage) return [];
    const out: [HTMLElement, HTMLElement, string][] = [];
    const pair = (k: Carried, theirs: string, ok: (mine: HTMLElement, to: HTMLElement) => boolean = () => true) => {
      const mine = el.querySelector<HTMLElement>(`.co-half-b [data-co-carry="${k}"]`);
      const to = [...stage.querySelectorAll<HTMLElement>(theirs)].find(seen);
      if (mine && to && ok(mine, to)) out.push([mine, to, CARRY[k]]);
    };
    // a title is carried as one line of type: one set on two lines is two pieces, and the browser carries neither
    const oneLine = (a: HTMLElement, b: HTMLElement) => a.getClientRects().length === 1 && b.getClientRects().length === 1;
    pair('lamp', '[data-co-lamp]');
    pair('title', '[data-co-title]', (mine, to) => oneLine(mine, to) && risen(mine));
    return out;
  };

  /**
   * The halves part once the line is across (`CUT[speed].part` after the strike). Where the browser can carry things
   * across a cut, the lamp and the title go over to Today's own (coldopen.css, the exit), each one thing for the
   * whole move. That transition is begun with the strike, so the frame or two its pictures take comes before the
   * line, not between the line and the parting; what is left of the line's time is then one delay for the halves
   * and the carried pair alike.
   */
  const part = (speed: Speed, full: boolean) => {
    const el = root.current;
    const { part: across, total } = CUT[speed];
    // what is left of the line's time: measured on the line itself, which starts drawing only once the pictures are
    // taken (the browser holds new animations while it takes them)
    const left = () => {
      const line = el?.querySelector<HTMLElement>('.co-half-b .co-blade > i')?.getAnimations()[0];
      return Math.max(0, across - Number(line?.currentTime ?? across));
    };
    const done = () => finish(full);
    /** the halves go, `wait` ms from now (the shell takes taps from here; the wall surges as they move) */
    const go = (wait: number) => {
      release();
      if (el) { el.style.setProperty('--co-wait', `${Math.round(wait)}ms`); el.dataset.open = ''; }
      setOpen(true);
      later(wait, () => ambient.pulse('surge'));
    };
    const pairs = el && typeof document.startViewTransition === 'function' ? carried(el) : [];
    if (!el || !pairs.length) { later(across, () => go(0)); later(total, done); return; }
    for (const [mine, , name] of pairs) wear(mine, name);
    el.dataset.carry = speed;
    let vt: ViewTransition;
    try {
      vt = document.startViewTransition(() => {
        bare();
        el.dataset.carried = '';
        for (const [, theirs, name] of pairs) wear(theirs, name);
      });
    } catch {
      bare();
      delete el.dataset.carry;
      later(across, () => go(0));
      later(total, done);
      return;
    }
    // a transition that has not ended a moment after the cut should have is skipped to its end
    const stop = () => { try { vt.skipTransition(); } catch { /* already over */ } done(); };
    vt.ready.then(() => {
      // the carried pair waits for the line exactly as the halves do: one clock for all of it
      const wait = left();
      if (wait) {
        for (const a of document.getAnimations()) {
          if ((a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) a.effect?.updateTiming({ delay: wait });
        }
      }
      go(wait);
      vt.finished.then(done, done);
      later(wait + total - across + ms.slow, stop);
    }, () => {
      // the browser dropped the transition: the halves part on their own, with Today's lamp and title under them
      bare();
      delete el.dataset.carry;
      const wait = left();
      go(wait);
      later(wait + total - across, done);
    });
    later(total + ms.cinematic * 2, stop);
  };

  /** The cut: the line, then the halves. `full` is what onDone is told. */
  const strike = (speed: Speed, full: boolean) => {
    if (state.current.phase === 'cut') return;
    clear();
    ambient.hold(false);
    if (reduce) { dissolve(full); return; }
    measure();
    state.current.phase = 'cut';
    state.current.full = full;
    // on the element at once, not on React's next render: the page under the gate is drawn again from this frame,
    // and the masks must be on before the halves can move
    const el = root.current;
    if (el) { el.dataset.phase = 'cut'; el.dataset.cut = speed; }
    setPhase('cut');
    setCut(speed);
    if (!quiet) sound('slash', { gain: speed === 'fast' ? 0.7 : 1 });
    // a buzz before any touch is refused by the browser: only after one
    if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive !== false) haptic('heavy');
    part(speed, full);
  };

  /** Less motion: the overlay dissolves in `fast`. */
  const dissolve = (full: boolean) => {
    state.current.phase = 'cut';
    state.current.full = full;
    if (root.current) root.current.dataset.phase = 'cut';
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
    state.current.lit = true;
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
    measure();
    const on = () => { if (state.current.phase !== 'cut') measure(); };
    window.addEventListener('resize', on);
    return () => { window.removeEventListener('resize', on); ambient.hold(false); release(); bare(); };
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

  const vars = { '--co-at-bill': `${AT.bill}ms` } as CSSProperties;
  return (
    <div ref={root} className="co" role="presentation" tabIndex={-1} onClick={tap} style={vars}
      data-mode={mode} data-phase={phase} data-cut={cut ?? undefined} data-lit={lit ? '' : undefined} data-art={art ? '' : undefined}
      data-open={open ? '' : undefined} data-reduce={reduce ? '' : undefined} data-replay={replay ? '' : undefined}>
      <div className="co-half co-half-a" aria-hidden="true"><Scene mode={mode} bill={bill} art={art} /></div>
      <div className="co-half co-half-b" aria-hidden="true"><Scene mode={mode} bill={bill} art={art} /></div>
      {mode === 'full' && (
        <div className="co-ui">
          <Button variant="quiet" className="co-begin" data-quiet="" tabIndex={phase === 'gate' ? 0 : -1}>Tap to begin</Button>
          <Button variant="quiet" size="sm" className="co-skip" tabIndex={phase === 'cut' ? -1 : 0}
            onClick={(e) => { e.stopPropagation(); skip(); }}>Skip</Button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {phase === 'gate' ? 'N/G12 Iron Room.' : mode === 'full' && bill.title ? `${bill.day}. ${bill.title}.` : ''}
      </p>
    </div>
  );
}
