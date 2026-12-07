// THE MEDAL (DESIGN.md section 5; taste board rows 7 and 9). One silhouette for the whole system: a rendered object
// lit by the lamp, in iron, brass or blood wax. Only the material and what is struck into it change.
//
//   <Medal kind="brass" figure={40} name="Incline Dumbbell Press" size={292} strike={0} onStrike={land} sweep />
//
//   the still  a render lit from straight above (tools/render-objects.mjs): satin metal with the record's blood enamel
//              ring inlaid, the brass graded matte and falling to soot down its lower rim (tools/grade-brass.py).
//              Nothing shows until it is decoded, and it is painted in one frame with what stands on it (decoding
//              "sync"): the figure, the rim and the mark are part of the still and never stand without it.
//   figure     struck deep into the field in Bodoni. The recess is ink in brass; in iron, whose field is dark, the cut
//              is bright. Either way its lower bevel catches the lamp, and it reads at 4.5:1 or better on the field.
//   name       the lift, stamped into the top of the rim in Martian Mono, at 200 px and up
//   seal       wax: the N/G12 slash pressed into it (the wordmark's cut), or the figure when one is given
//   strike     the medal sets down `strike` ms after it mounts (or after `from`, a page time on the caller's own
//              clock): from 1.06 and 7 px up to rest, on spring.heavy (no overshoot). It lands two `fast` steps
//              later, four fifths of the way down, with the last of the settle still to run: `onStrike(late)` fires
//              then (the caller's tap) and the one specular pass crosses the face. The set-down is placed on the
//              page's clock, so a busy page cannot hold it up; `onSet(lands)` says when it will land as soon as it is
//              placed, so a sound can be set to meet it. A still that is not decoded yet holds the strike back: it
//              never lands empty.
//   sweep      one specular pass across the face (`slow`), after `sweepDelay` ms, for a medal that is not struck
//   earned     false: the iron blank before its record's enamel is laid in (medal-iron-plain: blood belongs to a
//              record), unlit: about 30% of its light, falling to soot down the face. A figure given to it is stamped
//              in low relief with no lit bevel. Never a padlock, never an outline. When the record falls, it lights.
// Reduced motion: at rest from the first frame, no strike, no pass. Layout lives in src/screens/moments.css; only
// transform and opacity move.
import type { Transition } from 'framer-motion';
import { type CSSProperties, useId, useLayoutEffect, useRef } from 'react';
import { cssEase, ms, reducedMotion, spring } from '../motion/tokens';
import '../screens/moments.css';

export type MedalKind = 'iron' | 'brass' | 'seal';
/** a medal's still: its kind, or the blank an unearned medal is drawn from */
export type MedalStill = MedalKind | 'blank';

const DIR = `${import.meta.env.BASE_URL}assets/objects/renders/`;
const FILE: Record<MedalStill, string> = { iron: 'medal-iron', brass: 'medal-brass', seal: 'seal', blank: 'medal-iron-plain' };
/** The still and the half-size still of a medal. */
export const medalArt = (kind: MedalStill) => ({ full: `${DIR}${FILE[kind]}.webp`, half: `${DIR}${FILE[kind]}@512.webp` });
/** The still a medal of `size` css px is drawn from: the 1024 px render once the screen needs more than 512 device px. */
export function medalSrc(kind: MedalStill, size: number) {
  const dpr = typeof window === 'undefined' ? 2 : window.devicePixelRatio || 1;
  return size * dpr > 512 ? medalArt(kind).full : medalArt(kind).half;
}

/** stills decoded in this page's life: a medal drawn from one of them stands from its first frame */
const ready = new Set<string>();
const decoded = new Map<string, Promise<boolean>>();
const held: HTMLImageElement[] = [];
/** Resolves once `im` has loaded and been decoded (false if it cannot be shown), and remembers its still as ready. */
function decodeStill(im: HTMLImageElement, url: string): Promise<boolean> {
  const ok = () => { ready.add(url); return true; };
  const shown = () => (im.complete && im.naturalWidth > 0 ? ok() : false);
  if (typeof im.decode === 'function') return im.decode().then(ok, shown);
  return new Promise<boolean>((res) => {
    if (im.complete) { res(shown()); return; }
    im.addEventListener('load', () => res(ok()), { once: true });
    im.addEventListener('error', () => res(false), { once: true });
  });
}
/** Fetch and decode the still a medal of `size` px will use, ahead of its moment. Safe to call often. */
export function preloadMedal(kind: MedalStill, size = 320): Promise<boolean> {
  const url = medalSrc(kind, size);
  let p = decoded.get(url);
  if (!p && typeof Image !== 'undefined') {
    const img = new Image();
    img.src = url;
    held.push(img);
    p = decodeStill(img, url);
    decoded.set(url, p);
  }
  return p ?? Promise.resolve(false);
}

/** Start an animation at `at` (page time, performance.now()): placed on the page's clock, it plays on time on the
 *  compositor whatever the page is doing then. Where a start time cannot be set, it starts now. */
export function startAt(a: Animation, at: number) {
  try { a.startTime = at; } catch { a.play(); }
}

/**
 * A spring token sampled at 60 frames a second into Web Animations keyframes, from an offset of 1 to rest at 0, so
 * nothing solves a spring while the moment plays. `frame` turns the offset into a keyframe.
 */
export function springFrames(s: Transition, frame: (x: number) => Keyframe): { frames: Keyframe[]; duration: number } {
  const { stiffness: k = 100, damping: c = 10, mass: m = 1 } = s as { stiffness?: number; damping?: number; mass?: number };
  const dt = 0.001, step = 1 / 60, frames: Keyframe[] = [];
  let x = 1, v = 0, t = 0, next = 0;
  while (t < 2) {
    if (t >= next) { frames.push(frame(x)); next += step; }
    v += ((-k * x - c * v) / m) * dt;
    x += v * dt;
    t += dt;
    if (Math.abs(x) < 1e-3 && Math.abs(v) < 1e-2) break;
  }
  frames.push(frame(0));
  return { frames, duration: Math.round(t * 1000) };
}

/** the strike: from this scale and this far above, down to rest */
const STRIKE_FROM = 1.06;
const STRIKE_DROP = 7;
/** when a struck medal lands, from the start of its set-down: spring.heavy has come four fifths of the way by then */
export const STRIKE_LANDS = 2 * ms.fast;
const SET_DOWN = springFrames(spring.heavy, (x) => ({ transform: `translateY(${(-STRIKE_DROP * x).toFixed(2)}px) scale(${(1 + (STRIKE_FROM - 1) * x).toFixed(4)})` }));
/** below this the rim is too small to carry a name */
const RIM_MIN = 200;

const figureText = (f: string | number) => (typeof f === 'number' ? String(+f.toFixed(1)) : f);

/** The rim's band in the render, in a 100-unit box: where the name's letters sit (the border, between its groove and
 *  its chamfer: tools/gen-objects.mjs M.g2 to M.border, at render-objects.mjs's framing). */
const RIM_R = 36.1;
const RIM_SIZE = 3.7;
/** the longest arc a name may take, in the box's units (about 150 degrees of the top) */
const RIM_ARC = 88;

/** The lift's name stamped into the top of the rim: a recess whose lower lip catches the lamp. */
function Rim({ name }: { name: string }) {
  const id = `mr${useId().replace(/:/g, '')}`;
  // Martian Mono at 80% width advances about 0.55 em: a long name is set smaller, never cut
  const size = Math.min(RIM_SIZE, RIM_ARC / Math.max(1, name.length * 0.55));
  const r = RIM_R - size * 0.36;
  const arc = `M ${50 - r} 50 A ${r} ${r} 0 0 1 ${50 + r} 50`;
  const text = (cls: string, dy: number) => (
    <text className={cls} fontSize={size} transform={dy ? `translate(0 ${dy})` : undefined}>
      <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">{name}</textPath>
    </text>
  );
  return (
    <svg className="medal-rim" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <defs><path id={id} d={arc} /></defs>
      {text('medal-lit', 0)}
      {text('medal-cut', -Math.max(0.18, size * 0.06))}
    </svg>
  );
}

export interface MedalProps {
  kind?: MedalKind;
  /** what is struck in the field: a weight, a count */
  figure?: string | number;
  /** the lift, stamped into the rim at 200 px and up (brass and iron, earned) */
  name?: string;
  /** the box, in px. The object fills about four fifths of it; the rest is its own shadow. */
  size?: number;
  /** strike the medal down this many ms after it mounts (see the head of this file); omit for a medal at rest */
  strike?: number;
  /** the page time (performance.now()) `strike` is counted from, when not the mount: the caller's own clock */
  from?: number;
  /** as the strike is placed: the page time (performance.now()) the medal will land at, for a sound set to meet it */
  onSet?: (lands: number) => void;
  /** as the struck medal lands; `late` is how long after its landing the page got to it (ms) */
  onStrike?: (late: number) => void;
  sweep?: boolean;
  /** ms before the specular pass, for a medal that is not struck */
  sweepDelay?: number;
  earned?: boolean;
  /** read to assistive tech; without it the medal is decoration */
  label?: string;
  className?: string;
}

export function Medal({ kind = 'iron', figure, name, size = 96, strike, from, onSet, onStrike, sweep = false, sweepDelay = 0, earned = true, label, className = '' }: MedalProps) {
  const root = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const placed = useRef(onSet);
  placed.current = onSet;
  const landed = useRef(onStrike);
  landed.current = onStrike;
  // not earned yet: the blank, with no record's enamel in it (a wax seal is always a seal)
  const src = medalSrc(earned || kind === 'seal' ? kind : 'blank', size);
  const text = figure == null ? '' : figureText(figure);
  const struck = strike != null && earned;

  // The medal shows once its still is decoded, and not a frame before: its figure is type and would otherwise stand
  // without its coin. A still decoded before is shown with the first frame; the still is decoded in step with the
  // rest of the page (decoding="sync"), so the coin and the type on it are always painted together.
  useLayoutEffect(() => {
    const el = root.current, im = img.current;
    if (!el || !im || el.dataset.ready != null) return;
    if (ready.has(src) && im.complete && im.naturalWidth > 0) { el.dataset.ready = ''; return; }
    let dead = false;
    void decodeStill(im, src).then((ok) => { if (ok && !dead) el.dataset.ready = ''; });
    return () => { dead = true; };
  }, [src]);

  // The strike: held on its first frame until the still is decoded and its moment has come, then set down. Its start is
  // placed on the page's clock (the animations' start time), so the set-down plays on time on the compositor even when
  // the page is busy as it falls due; the landing is reported with how late its timer ran, for the beats that follow.
  useLayoutEffect(() => {
    const el = root.current, b = body.current, im = img.current;
    if (!struck || !el || !b || !im || reducedMotion()) return;
    const drop = b.animate(SET_DOWN.frames, { duration: SET_DOWN.duration, easing: 'linear', fill: 'both' });
    const fade = b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.fast, easing: cssEase('weight'), fill: 'both' });
    drop.pause();
    fade.pause();
    let dead = false, land = 0;
    const due = (from ?? performance.now()) + (strike ?? 0);
    const go = () => {
      if (dead) return;
      const at = Math.max(due, performance.now());
      startAt(drop, at);
      startAt(fade, at);
      const lands = at + STRIKE_LANDS;
      placed.current?.(lands);
      land = window.setTimeout(() => {
        if (dead) return;
        el.dataset.sweep = '';
        // the one pass crosses the face from the moment it landed, wherever the timer caught it
        if (typeof el.getAnimations === 'function') for (const a of el.getAnimations({ subtree: true })) if ('animationName' in a && a.animationName === 'medal-sweep') startAt(a, lands);
        landed.current?.(Math.max(0, performance.now() - lands));
      }, lands - performance.now());
    };
    // a still decoded before is ready now; any other holds the strike back until it is, so it never lands empty
    if (ready.has(src) && im.complete && im.naturalWidth > 0) go();
    else void decodeStill(im, src).then(go);
    return () => { dead = true; clearTimeout(land); drop.cancel(); fade.cancel(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const style = { '--medal': `${size}px`, ...(struck ? {} : { '--medal-sweep-at': `${sweepDelay}ms` }) } as CSSProperties;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  const len = Math.min(5, Math.max(1, text.length));
  const rim = earned && kind !== 'seal' && !!name && size >= RIM_MIN;
  return (
    <span ref={root} className={`medal ${earned ? '' : 'is-ghost'} ${className}`} data-kind={kind} data-sweep={sweep && !struck ? '' : undefined} style={style} {...a11y}>
      <span ref={body} className="medal-body">
        <img ref={img} className="medal-still" src={src} alt="" width={size} height={size} decoding="sync" draggable={false} />
        {rim && <Rim name={name} />}
        {text
          ? <span className="medal-fig" data-len={len}><span className="medal-lit">{text}</span>{earned && <span className="medal-cut" aria-hidden="true">{text}</span>}</span>
          : kind === 'seal' && <span className="medal-mark" aria-hidden="true"><i /></span>}
        {sweep && earned && <span className="medal-sweep"><i /></span>}
      </span>
    </span>
  );
}
