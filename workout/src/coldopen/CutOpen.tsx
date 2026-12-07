// THE COLD OPEN (DESIGN.md section 8): black; the lamp comes on over the wall; the name, then today's session;
// a blade cut opens the app. Styles and the picture: src/coldopen/coldopen.css.
//
//   full     the first open of the day. A gate: the room with the lamp off (the wall barely there, the pendant
//            hanging dark, the name on the 40% line), which is the picture index.html paints before any script
//            (tools/gen-boot.mjs, src/coldopen/boot.ts), and one iron thumb bar in Today's Start slot, Turn on the
//            light (a tap anywhere does the same, and unlocks sound). The filament catches as the finger lands.
//            Every beat is placed from that moment, read off the pointerdown's own timestamp (src/coldopen/clock.ts):
//            the lamp comes on with the release, the day and the session at 1.0 s with the narrator, the cut at
//            2.3 s, so a busy first frame shortens a wait instead of pushing the rest back. Skip is on screen until
//            the cut. Opened again from Settings (`replay`), it starts at the lamp: no gate.
//   short    later opens: the same unlit room and name (the launch picture), then the same cut one `slow` beat after
//            the first painted frame. No gate, no narrator. Under 1.2 s. A finger on it cuts at once: its
//            pointerdown starts the edge (at `base`), and the page takes taps as soon as the edge has passed.
//   reduced  the same gate; the light comes up over `fast` (opacity only), a still of 600 ms from the tap, then a
//            160 ms dissolve with the session's title gone from its first frame (Today's own stands under it): no
//            flicker, no wipe.
//
// THE CUT is the app's own (src/motion/route.tsx, the session's blade): the Cold Open is one picture, and one edge,
// 12 degrees off vertical, sweeps it away left to right with the 2 px --cut line riding it. The page under it is
// revealed only behind the edge. It is drawn with transforms alone (src/coldopen/sweep.ts): the picture sits in a
// clipper, a box turned by the blade's angle whose left side is the edge; the clipper slides right and the picture
// slides back by the same amount, so the picture stands still while the edge crosses it.
//
// Two things are carried across rather than cut, when the page under is Today and has them where they land (Today.tsx
// tags its own: data-co-lamp, data-co-title). The lamp is Today's own drawing in Today's place: it holds still (a dark
// one lights as the edge passes it). The session's title waits for the edge to clear it, then travels to Today's
// title on one baseline at one cap height (ease.weight); Today's title shows only as it lands, and Today's hero lines
// that it crosses are held back until then and come in on the 40 ms stagger as it lands, on its own clock. The line
// passes behind both. Whatever cannot be carried is cut with the picture.
//
// A finger at any point skips, from its pointerdown: the cut still plays, at `base`. The app is live under the overlay
// the whole time (nothing waits for the intro) and takes taps once the edge has passed. While the gate waits, the app
// is marked on its own element (data-veil on [data-shell]) and is neither laid out nor painted. Whatever the cut looks
// up in the app, it looks up in the page on stage ([data-route-stage]), never in a kept page behind it.
// onDone(true) only when the full version was begun.
import { type CSSProperties, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Button } from '../components/ui';
import { META, dayByKey } from '../data/program';
import { audioGraphNow, unlockAudio } from '../lib/audio';
import { audible, sound } from '../lib/sound';
import { today } from '../lib/today';
import { narrate, prefetch } from '../lib/vibe';
import { diffDays, fmtLong } from '../logic/dates';
import { dayNumber, planFor, storedPick } from '../logic/motivation';
import { featuredDay } from '../logic/schedule';
import { getState } from '../logic/store';
import { haptic } from '../motion/haptics';
import { cssEase, ease, ms, stagger } from '../motion/tokens';
import { bootWall, findBoot, holdBoot, sinceFirstPaint } from './boot';
import { AT, tapClock, until } from './clock';
import { type Sweep, passedAt, sweepOf, timeAt } from './sweep';
import './coldopen.css';

type Phase = 'gate' | 'play' | 'cut';
type Speed = 'slow' | 'fast';

/** the short version holds the launch picture this long, from its first painted frame, before the cut */
const BEAT = ms.slow;
/** the still of the reduced version, long enough to read the day and the session and no longer: in ms from the tap
 *  (full) or from the first painted frame (short) */
const STILL = { full: 600, short: 300 } as const;
/** the reduced version's narrator, in ms from the tap: while the still holds */
const SAID = 400;
/** The edge's sweep: the opens cross in `slow`, a skip in `base`. Its curve is the blade's (ease.cut). */
const SWEEP: Record<Speed, number> = { slow: ms.slow, fast: ms.base };
/** The title's move to Today's title: across the screen, so `settle` (a skip's at `base`), on ease.weight. */
const CARRY: Record<Speed, number> = { slow: ms.settle, fast: ms.base };
/** how far the edge is past the title when it leaves (px): the line's glow has gone by too */
const CLEAR = 24;
const BASE = import.meta.env.BASE_URL;
const WALL = `${BASE}assets/iron/wall-concrete-albedo.webp`;
const DUST = `${BASE}assets/iron/dust.webp`;
/** Today's hero lines (src/components/DayView.tsx, GlassWeek.tsx, Motivation.tsx) that lie across the title's way. */
const CROSSED = ['.td-dateline', '.td-line', '.td-swap', '.td-week', '.td-say'];
/** index.css's arrival animations: behind the edge the page is complete, so they land at once (as route.tsx's settle) */
const ARRIVALS = new Set(['arrive', 'title-rise']);

function lineGroup(): 'open' | 'missed' {
  const ss = getState().sessions;
  if (!ss.length) return 'open';
  const last = ss.reduce((m, s) => (s.date > m ? s.date : m), ss[0].date);
  return diffDays(today(), last) >= 2 ? 'missed' : 'open';
}

type Bill = { day: string; title: string };
/** The cut, measured: the screen, the lamp if it is carried, the title's way to Today's and the lines it crosses. */
type Plan = {
  box: DOMRect;
  lamp: HTMLElement | null;
  title: { mine: HTMLElement; to: HTMLElement; at: DOMRect; dx: number; dy: number; k: number; lines: HTMLElement[]; held: Animation[] } | null;
};
/** Today's line: the day and the session the app opens on, by Today's own rule (Today.tsx: a running session, else
 *  the pick made for the day, else the day's plan), so the title the cut carries is the title it lands on. Never throws. */
function billing(): Bill {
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
const Slash = () => <span className="co-slash"><i><i /></i></span>;

/**
 * The pendant Today hangs (Today.tsx, Lamp): the same drawing in the same place, painted in the same order (its light
 * over the shade), with its light on a switch. Off, it is a silhouette against the dark wall: the cord, the cap, the
 * shade's edges, the near rim. On, its mouth glows and it throws Today's halo and cone. Lit, the two pictures are one
 * (the lit rim is laid over the dark one at the strength that sums to Today's 0.78), so the cut can carry it whole.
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

/**
 * The scene, drawn twice: `pic` is the picture the edge cuts away (everything; what is carried is hidden in it), and
 * `top` holds what the cut carries over the line (the pendant's body and the session's title, all else hidden), laid
 * out exactly as in the picture. The short version is the gate's room without the bill.
 */
function Scene({ layer, mode, bill, dark, art }: { layer: 'pic' | 'top'; mode: 'full' | 'short'; bill: Bill; dark?: CSSProperties; art: boolean }) {
  const pic = layer === 'pic';
  const full = mode === 'full';
  return (
    <>
      {pic && <i className="co-dark" style={dark} />}
      {pic && full && (
        <div className="co-room">
          <i className="co-wall" style={art ? { backgroundImage: `url(${WALL})` } : undefined} />
          <div className="co-air"><i className="co-dust" style={art ? { backgroundImage: `url(${DUST})` } : undefined} /></div>
        </div>
      )}
      <Pendant />
      <div className="co-stack">
        <p className="co-name t-display-2" data-co-name={pic ? '' : undefined}>N<Slash />G12</p>
        <p className="co-room-name">Iron Room</p>
        {full && bill.title && (
          <>
            <p className="co-day co-clip t-label"><span className="co-rise">{bill.day}</span></p>
            <p className="co-title co-clip t-display-1"><span className="co-rise"><span className="co-carry" data-co-carry="title"><span>{bill.title}</span></span></span></p>
          </>
        )}
      </div>
    </>
  );
}

const seen = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
};

/** a line of type's cap height and the distance from its box's top to its baseline, in px (as route.tsx measures one) */
type Face = { cap: number; base: number };
let pen: CanvasRenderingContext2D | null | undefined;
function faceOf(el: HTMLElement): Face | null {
  const cs = getComputedStyle(el);
  let cap = (parseFloat(cs.fontSize) || 16) * 0.7;
  if (pen === undefined) pen = document.createElement('canvas').getContext('2d');
  if (pen) {
    pen.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const m = pen.measureText('H');
    if (m.actualBoundingBoxAscent > 0) cap = m.actualBoundingBoxAscent;
  }
  const probe = document.createElement('span');
  probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  el.appendChild(probe);
  const base = probe.getBoundingClientRect().top - el.getBoundingClientRect().top;
  probe.remove();
  return Number.isFinite(base) ? { cap, base } : null;
}

// ---- the finger that skips. A finger landing on the open cuts it at once, so the edge may have passed and the overlay
// gone before that finger lifts: its pointerup and the click after it must not land on the page under it (Resume, in
// the slot the gate's bar was in). They are swallowed once, wherever they land, as the app's own cut does for a finger
// held across it (src/motion/route.tsx); the page takes taps only from a fresh pointerdown. The lift is still the
// gesture a browser waits for before any sound: `lift` runs on it. Registered as this module loads, before
// src/motion/press.ts installs its listeners (src/main.tsx), so a swallowed click is never ticked either. ----
const fingers = new Map<number, () => void>();
/** until when (performance.now) the click that follows a swallowed pointerup is swallowed too */
let eatClick = 0;
function holdFinger(id: number, lift: () => void) { fingers.set(id, lift); }
if (typeof window !== 'undefined') {
  // a fresh press: whatever click comes now is its own, and a hold left over for its pointer (a mouse is always
  // pointer 1, and its release can be lost outside the window) is over. This runs before the overlay's own handler.
  window.addEventListener('pointerdown', (e) => { eatClick = 0; fingers.delete(e.pointerId); }, { capture: true, passive: true });
  window.addEventListener('pointerup', (e) => {
    const lift = fingers.get(e.pointerId);
    if (!lift) return;
    fingers.delete(e.pointerId);
    e.stopPropagation();
    eatClick = performance.now() + 1000;
    lift();
  }, { capture: true });
  window.addEventListener('pointercancel', (e) => { fingers.delete(e.pointerId); }, { capture: true, passive: true });
  // a click from a finger or a mouse (detail > 0; never a key) after a swallowed pointerup
  window.addEventListener('click', (e) => {
    if (!eatClick) return;
    const fresh = performance.now() > eatClick;
    if (fresh || e.detail === 0) { if (fresh) eatClick = 0; return; }
    eatClick = 0;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { capture: true });
}

/** when the browser is idle (a frame or two from now at most) */
const idle = (f: () => void) => {
  const ric = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(f, { timeout: ms.slow }); else window.setTimeout(f, 0);
};

export function CutOpen({ mode, reduce, onDone, quiet = false, replay = false }: {
  mode: 'full' | 'short';
  reduce: boolean;
  onDone: (full: boolean) => void;
  /** no sound at all (the classic vibe's replay) */
  quiet?: boolean;
  /** opened from inside the app (Settings > Replay intro): the dark comes down over the page, and the full open
   *  starts at the lamp */
  replay?: boolean;
}) {
  // the gate is for the first open of the day; a replay of the full open starts at the lamp
  const gated = mode === 'full' && !replay;
  const [phase, setPhase] = useState<Phase>(gated ? 'gate' : 'play');
  const [lit, setLit] = useState(false);
  // The lit wall's texture is asked for once the first screen has painted, and shown only once it is decoded. The
  // lamp coming on asks for it at once. The dark wall is the launch picture's own (bootWall), there from frame one;
  // without one (a replay) it comes up with the texture, the way eyes adjust.
  const [art, setArt] = useState(false);
  const [bill] = useState(billing);
  // the launch picture, when this is the app's first screen: it stays up over the overlay until the overlay has painted
  const [boot] = useState(findBoot);
  const [tile] = useState(() => (boot ? bootWall(boot) : null));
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
    const t = window.setTimeout(() => idle(load), 120);
    return () => { live = false; clearTimeout(t); };
  }, [mode]);
  const root = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  // Today's title and the lines it crosses, held back until the title lands
  const holds = useRef<Animation[]>([]);
  const planned = useRef<Plan | null>(null);
  // Today's lamp, held back while the overlay's stands in for it
  const lampHold = useRef<Animation | null>(null);
  const dropBoot = useRef<() => void>(() => {});
  const state = useRef<{ phase: Phase; finished: boolean; full: boolean; lit: boolean; passed: boolean; landed: boolean; from: HTMLElement | null }>(
    { phase: gated ? 'gate' : 'play', finished: false, full: false, lit: false, passed: false, landed: true, from: null });
  // when the finger landed on the gate (its pointerdown's own timestamp, page time), and the clock it started, which
  // every beat of the full open keeps (src/coldopen/clock.ts)
  const downAt = useRef<number | null>(null);
  const clock = useRef<number | null>(null);
  const later = (t: number, f: () => void) => { timers.current.push(window.setTimeout(f, t)); };
  /** at `at` ms on the clock that started at `t0` (at once, if that is already past) */
  const on = (t0: number, at: number, f: () => void) => later(until(t0, at, performance.now()), f);
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };

  // the app under the overlay is live but out of reach until the edge has passed
  const shell = () => document.querySelector<HTMLElement>('[data-shell]');
  const release = () => { shell()?.removeAttribute('inert'); };
  // While the gate waits, the app behind it is neither laid out nor painted (coldopen.css): the mark is on the shell
  // itself, so no rule has to look for the overlay from the top of the document. unveil() lets it be drawn.
  const unveil = () => { shell()?.removeAttribute('data-veil'); };
  /** the page on screen: whatever the cut looks for in the app, it looks for there (never in a kept page) */
  const onStage = () => document.querySelector<HTMLElement>('[data-route-stage]');
  const unhold = () => { for (const a of holds.current.splice(0)) a.cancel(); };
  const unholdLamp = () => { lampHold.current?.cancel(); lampHold.current = null; };

  const finish = (full: boolean) => {
    if (state.current.finished) return;
    state.current.finished = true;
    clear();
    release();
    dropBoot.current();
    unhold();
    // focus goes on to the page, if the overlay held it (a key, or a tap on one of its controls): back to the
    // control that opened the intro, or to the page's title
    const held = !!root.current && root.current.contains(document.activeElement);
    // The overlay goes in this frame, not on React's next render, as Today's own lamp comes back in its place: the
    // two are one picture, and must never both be up (the light would double) or both be gone.
    if (root.current) root.current.style.visibility = 'hidden';
    unholdLamp();
    onDone(full);
    if (held) {
      const back = state.current.from;
      if (back && back.isConnected) { back.focus({ preventScroll: true }); return; }
      // the title of the page on screen: a kept page's title behind it is never found, laid out or focused
      const to = onStage()?.querySelector<HTMLElement>('h1') ?? document.getElementById('main');
      if (to) {
        if (!to.hasAttribute('tabindex')) {
          to.setAttribute('tabindex', '-1');
          to.addEventListener('blur', () => to.removeAttribute('tabindex'), { once: true });
        }
        to.focus({ preventScroll: true });
      }
    }
  };

  /** The page under the overlay is complete behind the edge: its own arrival animations land at once. */
  const settle = (stage: HTMLElement) => {
    if (typeof CSSAnimation === 'undefined' || typeof stage.getAnimations !== 'function') return;
    for (const a of stage.getAnimations({ subtree: true })) {
      if (!(a instanceof CSSAnimation) || !ARRIVALS.has(a.animationName)) continue;
      const t = (a.effect as KeyframeEffect | null)?.target;
      if (t && stage.contains(t)) { try { a.finish(); } catch { /* an endless one */ } }
    }
  };

  /** The session's title is carried only once it is up: one still under its floor is cut with the picture. Caught
   *  rising, it is set at its place first, so it leaves from where it was going to stand. */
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

  /** Today's lamp and title, when Today is the page under the overlay and has them where the intro's land. */
  const counterparts = (el: HTMLElement, stage: HTMLElement | null) => {
    const lamp = el.querySelector<HTMLElement>('.co-top .co-lamp');
    const title = el.querySelector<HTMLElement>('.co-top [data-co-carry="title"]');
    const find = (sel: string) => (stage ? [...stage.querySelectorAll<HTMLElement>(sel)].find(seen) ?? null : null);
    // the lamp holds still only where Today's hangs in the same place (on a phone; the desktop's is in its column)
    const theirLamp = lamp ? find('[data-co-lamp]') : null;
    const same = (a: DOMRect, b: DOMRect) => Math.abs(a.left - b.left) < 1 && Math.abs(a.top - b.top) < 1 && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;
    const lampOk = !!lamp && !!theirLamp && same(lamp.getBoundingClientRect(), theirLamp.getBoundingClientRect());
    // a title is carried as one line of type: one set on two lines is two pieces
    const theirTitle = title ? find('[data-co-title]') : null;
    const one = (x: Element | null) => !!x && x.getClientRects().length === 1;
    const titleOk = !!title && !!theirTitle && one(title.firstElementChild) && one(theirTitle) && risen(title);
    return { lamp: lampOk && lamp && theirLamp ? { mine: lamp, to: theirLamp } : null, title: titleOk && title && theirTitle ? { mine: title, to: theirTitle } : null };
  };

  /**
   * What the cut will do, measured while nothing moves (a moment before it, or as it is struck): the size of the
   * screen, whether the lamp is carried, and the title's way to Today's title on one baseline at one cap height.
   * Today's title and the hero lines the title crosses are held back from here, unseen under the picture.
   */
  const plan = (): Plan | null => {
    const el = root.current;
    if (!el) return null;
    unhold();
    unholdLamp();
    const box = el.getBoundingClientRect();
    const stage = onStage();
    if (stage) settle(stage);
    const { lamp, title } = counterparts(el, stage);
    // Today's lamp is held back while the carried one stands in for it (they are one picture: two would double the light)
    if (lamp) {
      const h = lamp.to.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' });
      h.persist?.();
      lampHold.current = h;
    }
    let carry: Plan['title'] = null;
    if (title && stage) {
      const { mine, to } = title;
      const lines = [...new Set(CROSSED.flatMap((sel) => [...stage.querySelectorAll<HTMLElement>(sel)]))].filter(seen)
        .map((x) => ({ x, top: x.getBoundingClientRect().top })).sort((p, q) => p.top - q.top).map((l) => l.x);
      const a = mine.getBoundingClientRect(), b = to.getBoundingClientRect();
      const fa = faceOf(mine), fb = faceOf(to);
      const k = fa && fb && fa.cap > 0 && fb.cap > 0 ? fb.cap / fa.cap : 1;
      const dx = b.left - a.left;
      const dy = fa && fb ? b.top + fb.base - (a.top + k * fa.base) : b.top - a.top;
      const hold = (x: HTMLElement) => {
        const h = x.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: 'forwards' });
        h.persist?.();
        holds.current.push(h);
        return h;
      };
      hold(to);
      carry = { mine, to, at: a, dx, dy, k, lines, held: lines.map(hold) };
    }
    return { box, lamp: lamp?.mine ?? null, title: carry };
  };

  /**
   * The title waits for the edge to clear it, then goes to Today's title. The lines it crossed come in on the stagger
   * as it lands, on its own clock; the faces change when it stops: Today's title in its place, the traveller gone.
   */
  const carryTitle = (el: HTMLElement, s: Sweep, box: DOMRect, speed: Speed, t: NonNullable<Plan['title']>) => {
    // its bottom right corner is the last of it the edge reaches
    const wait = Math.round(passedAt(s, t.at.right - box.left, t.at.bottom - box.top, CLEAR) * SWEEP[speed]);
    const weight = cssEase('weight');
    const run = t.mine.animate([{ translate: '0 0', scale: '1' }, { translate: `${t.dx.toFixed(2)}px ${t.dy.toFixed(2)}px`, scale: t.k.toFixed(4) }],
      { duration: CARRY[speed], delay: wait, easing: weight, fill: 'forwards' });
    // The weight curve has it all but home a little before half its time, and spends the rest settling: the lines
    // start in as it lands there, so that title and lines read as one move. They are set going now, each held at its
    // first frame until its turn (fill backwards stands in for the hold), and they keep the title's clock: no timer
    // stands between the landing and the stagger, so a busy main thread cannot hold the lines back from it.
    const home = wait + Math.round(timeAt(ease.weight, 0.95) * CARRY[speed]);
    const lines = t.lines.map((x, i) => x.animate([{ opacity: 0, translate: '0 12px' }, { opacity: 1, translate: '0 0' }],
      { duration: ms.slow, delay: home + stagger(i) * 1000, easing: weight, fill: 'backwards' }));
    for (const h of t.held) h.cancel();
    run.ready.then(() => { if (run.startTime !== null) for (const a of lines) a.startTime = run.startTime; }, () => {});
    const land = () => {
      if (state.current.landed) return;
      state.current.landed = true;
      el.dataset.landed = '';
      unhold();
      if (state.current.passed) finish(state.current.full);
    };
    state.current.landed = false;
    run.finished.then(land, land);
    later(wait + CARRY[speed] + ms.slow, land);
  };

  /** The cut: one edge sweeps the picture away. `full` is what onDone is told. */
  const strike = (speed: Speed, full: boolean) => {
    if (state.current.phase === 'cut') return;
    clear();
    // the launch picture never stands over the cut, and the page behind is drawn from here
    dropBoot.current();
    unveil();
    ambient.hold(false);
    if (reduce) { unhold(); dissolve(full); return; }
    const el = root.current;
    if (!el) { finish(full); return; }
    state.current.phase = 'cut';
    state.current.full = full;
    // the plan made a moment ago, if the screen is as it was then
    const was = planned.current;
    planned.current = null;
    const p = was && was.box.width === innerWidth && was.box.height === innerHeight ? was : plan();
    if (!p) { finish(full); return; }
    const { box, lamp, title } = p;
    const s = sweepOf(box.width, box.height);
    const px = (n: number) => `${n.toFixed(2)}px`;
    const geometry: [string, string][] = [['--co-w', px(s.W)], ['--co-h', px(s.H)], ['--co-m', px(s.M)], ['--co-big', px(s.big)], ['--co-tall', px(s.tall)],
      ['--co-a0', px(s.a0)], ['--co-a1', px(s.a1)], ['--co-e0', px(s.e0)], ['--co-e1', px(s.e1)], ['--co-sweep', `${SWEEP[speed]}ms`]];
    for (const [k, v] of geometry) el.style.setProperty(k, v);
    // what cannot be carried is cut with the picture
    if (!lamp) el.dataset.cutLamp = '';
    if (!title) el.dataset.cutTitle = '';
    // a dark lamp that is carried (from the gate, or the short open) comes on as the edge reaches its shade: its mouth
    // and its light, which stand in for Today's until the overlay goes
    const glow: Animation[] = [];
    const shade = lamp && !state.current.lit ? lamp.querySelector('.co-lamp-shade')?.getBoundingClientRect() : null;
    if (lamp && shade) {
      const at = Math.round(passedAt(s, shade.left - box.left, shade.top - box.top) * SWEEP[speed]);
      for (const part of lamp.querySelectorAll('.co-lamp-on, .co-lamp-halo, .co-lamp-cone')) {
        glow.push(part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.instant, delay: at, easing: cssEase('weight'), fill: 'both' }));
      }
    }
    // on the element at once, not on React's next render: the sweep starts with the next frame. The app behind is
    // let go here too (it is still under the overlay, which takes every tap until the edge has passed): letting go
    // restyles the whole page, which belongs before the motion, not in the middle of it.
    el.dataset.cut = speed;
    el.dataset.phase = 'cut';
    setPhase('cut');
    release();
    if (!quiet) {
      const slash = () => sound('slash', { gain: speed === 'fast' ? 0.7 : 1 });
      // With no sound played yet (a later open, cut by its first touch), making the audio context would hold the
      // edge's first frame back: the slash waits for that frame instead.
      if (audioGraphNow()) slash(); else requestAnimationFrame(() => { window.setTimeout(slash, 0); });
    }
    // a buzz before any touch is refused by the browser: only after one
    if ((navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive !== false) haptic('heavy');
    if (title) carryTitle(el, s, box, speed, title);
    // the edge has passed: the overlay lets taps through to the app, and the wall's light may change
    const passed = () => {
      if (state.current.passed || state.current.finished) return;
      state.current.passed = true;
      el.dataset.passed = '';
      ambient.pulse('surge');
      if (state.current.landed) finish(full);
    };
    const clip = el.querySelector('.co-cut')?.getAnimations().find((a) => (a as CSSAnimation).animationName === 'co-clip');
    if (clip) clip.finished.then(passed, passed);
    // The sweep runs on the compositor, which starts it only once its first frame is drawn; the lamp's mouth (an SVG
    // shape, drawn on the main thread) would start a frame or more ahead of it. The lamp keeps the sweep's clock.
    if (clip && glow.length) clip.ready.then(() => { for (const g of glow) if (clip.startTime !== null) g.startTime = clip.startTime; }, () => {});
    later(SWEEP[speed] + ms.slow, passed);
  };

  /** Less motion: the overlay dissolves in `fast`. The session's title goes from its first frame: Today's own stands
   *  in its place under the overlay, and the same words are never on screen twice. */
  const dissolve = (full: boolean) => {
    state.current.phase = 'cut';
    state.current.full = full;
    if (root.current) { root.current.dataset.phase = 'cut'; root.current.dataset.dissolve = ''; }
    setPhase('cut');
    release();
    root.current?.setAttribute('data-passed', '');
    const a = root.current?.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: ms.fast, easing: 'linear', fill: 'forwards' });
    if (a) a.finished.then(() => finish(full), () => finish(full)); else finish(full);
    later(ms.fast + 120, () => finish(full));
  };

  /** A moment before the cut: the picture is given its own layer (coldopen.css) and the cut is planned, so that its
   *  first frame has nothing to draw or measure. */
  const prime = () => {
    if (reduce || state.current.phase === 'cut') return;
    root.current?.setAttribute('data-prime', '');
    planned.current = plan();
  };

  /** The run after the lamp: the bill with the narrator, then the cut, each at its time on the clock begun at `t0`. */
  const play = (t0: number) => {
    if (reduce) {
      on(t0, SAID, () => narrate(lineGroup(), { gap: 0 }));
      on(t0, STILL.full, () => strike('slow', true));
      return;
    }
    on(t0, AT.bill, () => narrate(lineGroup(), { gap: 0 }));
    on(t0, AT.cut - ms.slow, prime);
    on(t0, AT.cut, () => strike('slow', true));
  };

  /** The lamp comes on (the tap at the gate, or a replay's first frame). */
  const begin = () => {
    if (state.current.lit || state.current.phase === 'cut') return;
    // the clock starts when the finger landed, not when this runs: a late click shortens the waits, never the beats
    const t0 = tapClock(downAt.current, performance.now());
    downAt.current = null;
    clock.current = t0;
    unlockAudio();
    state.current.phase = 'play';
    state.current.lit = true;
    // The light comes on in this frame, not on React's next render, and the day and the session are set on the clock
    // (their rise waits --co-at-bill from t0; coldopen.css). Less motion fades the light in at once instead.
    const el = root.current;
    if (el) {
      el.dataset.phase = 'play';
      el.dataset.lit = '';
      if (!reduce && typeof CSSAnimation !== 'undefined' && typeof el.getAnimations === 'function') {
        for (const a of el.getAnimations({ subtree: true })) if (a instanceof CSSAnimation && a.animationName === 'co-rise') a.startTime = t0;
      }
    }
    setPhase('play');
    setArt(true);
    setLit(true);
    if (!quiet) sound('lamp-on');
    haptic('light');
    // The app behind the overlay is laid out, and then the wall behind it wakes, once the filament has caught and
    // dipped: the lamp's first frames stay light, and the two are two short tasks, not one long one. Both are ready
    // long before the cut shows them. Less motion has no dip to keep light and a short still: the app is let in at
    // once, so it has settled long before the dissolve shows it.
    later(reduce ? 0 : ms.slow, () => idle(() => { unveil(); idle(() => ambient.hold(false)); }));
    play(t0);
  };

  // The finger lands on the gate: the filament catches at once, before the tap is even a tap (coldopen.css), and the
  // clock starts. A touch that never becomes a tap lets it go again. Once the open is playing, the finger landing is
  // the skip: the edge starts on the pointerdown, not on the click that follows it.
  const touch = (e: React.PointerEvent) => {
    if (!e.isPrimary || e.button > 0) return;
    const p = state.current.phase;
    if (p === 'play') {
      skip();
      // its lift reaches nothing under the overlay, and it wakes the sound for the slash it asked for
      holdFinger(e.pointerId, () => { if (!quiet && audible('slash')) unlockAudio(); });
      return;
    }
    if (p !== 'gate' || (e.target instanceof Element && e.target.closest('.co-skip'))) return;
    downAt.current = e.timeStamp;
    root.current?.setAttribute('data-catch', '');
  };
  const untouch = (e: React.PointerEvent) => {
    if (e.type === 'pointercancel') downAt.current = null;
    if (state.current.phase === 'gate') later(ms.slow, () => { if (state.current.phase === 'gate') root.current?.removeAttribute('data-catch'); });
  };

  useLayoutEffect(() => {
    // While the gate waits for its tap, the app behind it is not drawn at all (coldopen.css): marked before the
    // document is first styled, so its first frame costs only the gate.
    if (state.current.phase === 'gate') shell()?.setAttribute('data-veil', '');
    // the launch picture stays up over the overlay until the overlay has painted with its fonts
    if (boot) dropBoot.current = holdBoot(boot);
    // opened from inside the app: the overlay takes the focus, and gives it back at the end
    const at = document.activeElement;
    if (at instanceof HTMLElement && at !== document.body && !root.current?.contains(at)) { state.current.from = at; root.current?.focus({ preventScroll: true }); }
    shell()?.setAttribute('inert', '');
    // the gate is opaque and waits for a tap: the wall behind it draws nothing until the lamp comes on
    if (state.current.phase === 'gate') ambient.hold(true);
    return () => { dropBoot.current(); ambient.hold(false); unveil(); release(); unhold(); unholdLamp(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode === 'full') prefetch(['lamp-on', 'slash', 'open-0']);
    // a replay of the full open starts at the lamp (on its second run, React's development check, it only re-arms,
    // on the clock it began)
    if (mode === 'full' && !gated) { if (state.current.lit) play(clock.current ?? performance.now()); else begin(); }
    // later opens run on their own: the launch picture for a beat from its first frame, then the cut
    if (mode === 'short') {
      prime();
      later(Math.max(0, (reduce ? STILL.short : BEAT) - (replay ? 0 : sinceFirstPaint())), () => strike('slow', false));
    }
    // Escape skips; Enter and Space do what a tap does (the two buttons of the gate answer for themselves)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') skip();
      else if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof Element && e.target.closest('button'))) { e.preventDefault(); downAt.current = null; tap(); }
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
  // A click: at the gate it turns the light on. Later, a finger has already skipped on its way down (and its click is
  // swallowed); a key's click still skips here, and wakes the sound for the slash.
  const tap = () => {
    if (state.current.phase === 'gate') { begin(); return; }
    if (!quiet && audible('slash')) unlockAudio();
    skip();
  };

  const dark: CSSProperties | undefined = tile ? { backgroundImage: `url("${tile}")` } : art ? { backgroundImage: `url(${WALL})` } : undefined;
  const vars = { '--co-at-bill': `${AT.bill}ms` } as CSSProperties;
  return (
    <div ref={root} className="co" role="presentation" tabIndex={-1} style={vars}
      onClick={tap} onPointerDown={touch} onPointerUp={untouch} onPointerCancel={untouch}
      data-mode={mode} data-phase={phase} data-lit={lit ? '' : undefined} data-dark={dark ? '' : undefined}
      data-reduce={reduce ? '' : undefined} data-replay={replay ? '' : undefined}>
      <div className="co-cut">
        <div className="co-pic">
          <div className="co-scene" aria-hidden="true"><Scene layer="pic" mode={mode} bill={bill} dark={dark} art={art} /></div>
          {mode === 'full' && (
            <div className="co-ui">
              {gated && <Button variant="secondary" size="lg" className="co-begin" data-quiet="" tabIndex={phase === 'gate' ? 0 : -1}>Turn on the light</Button>}
              <Button variant="quiet" size="sm" className="co-skip" tabIndex={phase === 'cut' ? -1 : 0}
                onClick={(e) => { e.stopPropagation(); skip(); }}>Skip</Button>
            </div>
          )}
        </div>
      </div>
      <span className="co-edge" aria-hidden="true"><i /></span>
      <div className="co-top" aria-hidden="true"><Scene layer="top" mode={mode} bill={bill} art={art} /></div>
      <p className="sr-only" aria-live="polite">
        {phase === 'gate' ? 'N/G12 Iron Room.' : mode === 'full' && bill.title && lit ? `${bill.day}. ${bill.title}.` : ''}
      </p>
    </div>
  );
}
