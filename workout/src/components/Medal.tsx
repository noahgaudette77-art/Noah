// THE MEDAL (DESIGN.md section 5; taste board rows 7 and 9). One silhouette for the whole system, drawn one way
// everywhere: the record screen, the records wall, the weekly report's seal and the share cards all strike their
// figure and their name with drawMedalFace(). Only the material and what is struck into it change.
//
//   <Medal kind="brass" figure={40} name="Incline Dumbbell Press" size={292} strike={at} onStrike={land} />
//
//   the still  a render lit from straight above (tools/render-objects.mjs): satin metal with the record's blood enamel
//              ring inlaid, the brass graded matte and falling to soot down its lower rim (tools/grade-brass.py).
//   figure     struck in relief, in Bodoni. Brass: raised numerals in a fill mixed from amber-core, amber and rust
//              (iron: bone-2, concrete and dim), lit from above: a 1 px bone-hi light along their top edges, a 1 to 2 px
//              shadow under their bottom edges (amber-deep on brass, ink on iron), and ink only in their counters. The
//              matte grain of the still runs through them, so they are the coin's own metal. Wax (the seal) is
//              pressed in instead: a recess in blood-dark with a lit lower lip.
//   name       the lift, stamped into the top of the rim in Martian Mono, at the same proportion at every size (at
//              96 px it reads as engraving). Earned brass and iron only.
//              The figure and the name are drawn on one canvas over the still, at the screen's pixel density; the medal
//              shows once the still is decoded and that canvas drawn, in one frame: nothing stands without its coin.
//   seal       wax: the N/G12 slash pressed into it (the wordmark's cut), or the figure when one is given
//   strike     a promise of the page time (performance.now()) its set-down may start at. The medal sets down from 1.06
//              and 8 px up to rest on spring.heavy over `slow`, coming out of the dark over `fast`. It starts once its
//              still is decoded, its face drawn and that time has come, and never in the past: a medal that is late
//              starts when it is ready and lands whole. `onSet(lands)` says when it will land as soon as it is placed,
//              so a sound can be set to meet it; `onStrike(late)` fires as it lands (four fifths of the way down), and
//              the one lamp glint crosses its face from that moment.
//   sweep      the same glint, `sweepDelay` ms after the medal is drawn, for a medal that is not struck
//   earned     false: the blank, a solid, unstruck iron disc with its rim (medal-iron-plain, graded unlit): no figure, no
//              name, no enamel ring, and nothing of the wall showing through it. When the record falls, it is struck.
// Reduced motion: at rest from the first frame, no strike, no glint. Layout lives in src/screens/moments.css; only
// transform and opacity move.
import type { Transition } from 'framer-motion';
import { type CSSProperties, useLayoutEffect, useRef } from 'react';
import bodoniUrl from '../styles/fonts/bodoni-moda-latin-opsz-normal-kern.woff2?url';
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
const held = new Map<string, HTMLImageElement>();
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
    held.set(url, img);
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

/** A spring token solved from an offset of 1 to rest at 0 (1 ms steps), sampled at 60 frames a second of its own time
 *  until it is within `rest` of rest. */
function solve(s: Transition, rest: number) {
  const { stiffness: k = 100, damping: c = 10, mass: m = 1 } = s as { stiffness?: number; damping?: number; mass?: number };
  const dt = 0.001, step = 1 / 60, xs: number[] = [];
  let x = 1, v = 0, t = 0, next = 0;
  while (t < 2) {
    if (t >= next) { xs.push(x); next += step; }
    v += ((-k * x - c * v) / m) * dt;
    x += v * dt;
    t += dt;
    if (Math.abs(x) < rest && Math.abs(v) < rest * 10) break;
  }
  xs.push(0);
  return { xs, duration: Math.round(t * 1000) };
}
/**
 * A spring token sampled at 60 frames a second into Web Animations keyframes, from an offset of 1 to rest at 0, so
 * nothing solves a spring while the moment plays. `frame` turns the offset into a keyframe.
 */
export function springFrames(s: Transition, frame: (x: number) => Keyframe): { frames: Keyframe[]; duration: number } {
  const { xs, duration } = solve(s, 1e-3);
  return { frames: xs.map(frame), duration };
}
/**
 * A spring token's motion played over a duration token (`over`, ms): the same curve, run until it is within half a
 * percent of rest, fitted to that duration. `lands` is when it is four fifths of the way (ms from its start).
 */
export function springOver(s: Transition, over: number, frame: (x: number) => Keyframe): { frames: Keyframe[]; lands: number } {
  const { xs } = solve(s, 5e-3);
  const at = xs.findIndex((x) => x <= 0.2);
  return { frames: xs.map(frame), lands: Math.round((Math.max(0, at) / (xs.length - 1)) * over) };
}

/** the strike: from this scale and this far above, down to rest */
const STRIKE_FROM = 1.06;
const STRIKE_DROP = 8;
const SET_DOWN = springOver(spring.heavy, ms.slow, (x) => ({ transform: `translateY(${(-STRIKE_DROP * x).toFixed(2)}px) scale(${(1 + (STRIKE_FROM - 1) * x).toFixed(4)})` }));
/** when a struck medal lands, from the start of its set-down: spring.heavy has come four fifths of the way by then */
export const STRIKE_LANDS = SET_DOWN.lands;

const figureText = (f: string | number) => (typeof f === 'number' ? String(+f.toFixed(1)) : f);

// ---------------------------------------------------------------- the face, drawn one way everywhere

type G = CanvasRenderingContext2D;
// DESIGN.md section 1 (a canvas cannot read the stylesheet's variables)
const INK = '#100F0E', BONE_HI = '#FFFAF0', BONE_2 = '#E2DBCC', CONCRETE = '#B5AEA2', DIM = '#8F887D';
const AMBER = '#FF9A2E', AMBER_CORE = '#FFD45A', AMBER_DEEP = '#9A3D14', RUST = '#9C4A22', BLOOD = '#B3121B', BLOOD_DARK = '#4A0006';
const rgb3 = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** color-mix(in srgb, a t, b) */
const mixHex = (a: string, b: string, t: number) => { const x = rgb3(a), y = rgb3(b); return `rgb(${x.map((v, i) => Math.round(v * t + y[i] * (1 - t))).join(',')})`; };
const rgba = (hex: string, a: number) => `rgba(${rgb3(hex).join(',')},${a})`;

/** What a figure is struck in, by metal: the raised face top to bottom (the lamp falls off down it), the light on its
 *  top edges, the shadow under its bottom edges, the ink in its counters, and the darker lower bevel inside it. */
const RELIEF = {
  brass: { face: [[0, mixHex(AMBER_CORE, AMBER, 0.6)], [0.5, mixHex(AMBER, RUST, 0.75)], [1, mixHex(AMBER, RUST, 0.42)]], hi: BONE_HI, shadow: AMBER_DEEP, counter: INK, low: AMBER_DEEP, lowA: 0.6 },
  iron: { face: [[0, BONE_2], [0.55, CONCRETE], [1, DIM]], hi: BONE_HI, shadow: INK, counter: INK, low: DIM, lowA: 0.9 },
} as const;
/** the field the figure is struck into, as a share of the box, and the figure's size by its length (1 to 5 characters) */
const FIELD = { brass: 0.58, iron: 0.58, seal: 0.45 } as const;
const K = [0, 0.62, 0.56, 0.42, 0.34, 0.27];

// The figure is struck in Bodoni at a small optical size, whose hairlines are sturdy enough to carry a bevel; the
// canvas cannot ask for a variation, so the face is loaded once more, fixed at that size (the kerned file the
// stylesheet already serves, so it comes from the cache). The rim is set in Martian Mono.
const STRUCK_FACE = 'Bodoni Moda Struck';
const FIG = `"${STRUCK_FACE}", "Bodoni Moda Variable", "Bodoni 72", Didot, Georgia, serif`;
const RIM = '"Martian Mono Variable", ui-monospace, Menlo, monospace';
let fonts: Promise<boolean> | null = null;
/** The faces a medal is struck in, loaded once. Resolves false where fonts cannot be loaded (the face is then drawn
 *  in whatever the page has). */
export function medalFonts(): Promise<boolean> {
  if (!fonts) {
    fonts = (async () => {
      if (typeof document === 'undefined' || !document.fonts || typeof FontFace === 'undefined') return false;
      const face = new FontFace(STRUCK_FACE, `url(${bodoniUrl}) format('woff2')`, { weight: '400 900', style: 'normal', variationSettings: "'opsz' 6" } as FontFaceDescriptors);
      await face.load();
      document.fonts.add(face);
      await document.fonts.load(`560 12px ${RIM}`, 'Press');
      return true;
    })().catch(() => false);
  }
  return fonts;
}

const spacing = (g: G, px: number) => { try { (g as G & { letterSpacing?: string }).letterSpacing = `${px.toFixed(2)}px`; } catch { /* older canvas */ } };
const stretch = (g: G, v: string) => { try { (g as unknown as { fontStretch?: string }).fontStretch = v; } catch { /* older canvas */ } };
function tile(w: number, h: number, font: string, ls: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.font = font; spacing(g, ls); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  return [c, g];
}
/** `src` painted in one fill where it is drawn (its alpha kept): a colour, or a gradient made on the tile's own context */
function tint(src: HTMLCanvasElement, fill: string | ((g: G) => CanvasGradient), dx = 0, dy = 0): HTMLCanvasElement {
  const [c, g] = tile(src.width, src.height, '10px serif', 0);
  g.drawImage(src, dx, dy);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = typeof fill === 'string' ? fill : fill(g); g.fillRect(0, 0, c.width, c.height);
  return c;
}
/** `a` with `b` (lowered by `dy`) taken away: the edges of `a` that face up (dy > 0) or down (dy < 0) */
function edgeOf(a: HTMLCanvasElement, dy: number): HTMLCanvasElement {
  const [c, g] = tile(a.width, a.height, '10px serif', 0);
  g.drawImage(a, 0, 0);
  g.globalCompositeOperation = 'destination-out';
  g.drawImage(a, 0, dy);
  return c;
}

/** The counters of a glyph mask: the background its strokes enclose, which no path from the tile's edge reaches. */
function countersOf(mask: Uint8ClampedArray, w: number, h: number): ImageData {
  const n = w * h, solid = new Uint8Array(n), seen = new Uint8Array(n), stack = new Int32Array(n);
  // the faint edge of a hairline still closes its counter
  for (let i = 0; i < n; i++) solid[i] = mask[i * 4 + 3] >= 40 ? 1 : 0;
  let top = 0;
  const push = (i: number) => { if (!solid[i] && !seen[i]) { seen[i] = 1; stack[top++] = i; } };
  for (let x = 0; x < w; x++) { push(x); push(n - w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (top) {
    const i = stack[--top], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < n - w) push(i + w);
  }
  const out = new ImageData(w, h);
  for (let i = 0; i < n; i++) if (!solid[i] && !seen[i]) out.data[i * 4 + 3] = 255;
  return out;
}

/** The still's grain under the figure: each pixel's light less the light around it (a box blur), so the raised face
 *  carries the same matte texture as the field it is struck from. */
function grainOf(still: { img: CanvasImageSource; x: number; y: number; size: number }, ox: number, oy: number, w: number, h: number, r: number) {
  const [, sg] = tile(w, h, '10px serif', 0);
  sg.drawImage(still.img, still.x - ox, still.y - oy, still.size, still.size);
  const d = sg.getImageData(0, 0, w, h).data;
  const n = w * h, L = new Float32Array(n), T = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
  for (let y = 0; y < h; y++) {
    let acc = 0, cnt = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) { acc += L[y * w + x + r]; cnt++; }
      if (x - r - 1 >= 0) { acc -= L[y * w + x - r - 1]; cnt--; }
      if (x >= 0) T[y * w + x] = acc / cnt;
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0, cnt = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) { acc += T[(y + r) * w + x]; cnt++; }
      if (y - r - 1 >= 0) { acc -= T[(y - r - 1) * w + x]; cnt--; }
      if (y >= 0) B[y * w + x] = acc / cnt;
    }
  }
  for (let i = 0; i < n; i++) L[i] -= B[i];
  return L;
}

/** A figure raised from the field, lit from above (see the head of this file). `unit` is one css px in the canvas's
 *  pixels; `still`, where the still is drawn on that canvas, lends the face its grain. */
function relief(g: G, text: string, cx: number, cy: number, px: number, unit: number, css: number, kind: 'brass' | 'iron', still?: FaceStill) {
  const tone = RELIEF[kind];
  const font = `600 ${px}px ${FIG}`, ls = -0.025 * px;
  const [, mg] = tile(1, 1, font, ls);
  const m = mg.measureText(text);
  const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent, left = m.actualBoundingBoxLeft, right = m.actualBoundingBoxRight;
  const pad = Math.ceil(4 * unit + 2);
  const w = Math.ceil(left + right + 2 * pad), h = Math.ceil(asc + desc + 2 * pad);
  // the ink's middle on (cx, cy), 3% of the size low, on whole pixels
  const ox = Math.round(cx - (pad + (left + right) / 2)), oy = Math.round(cy - (pad + (asc + desc) / 2) + px * 0.03);
  const hl = Math.max(1, Math.round(unit)), sh = Math.max(1, Math.round(unit * (css >= 200 ? 1.5 : 1)));

  // the glyphs, white on clear
  const [mask, gx] = tile(w, h, font, ls);
  gx.fillStyle = '#fff'; gx.fillText(text, pad + left, pad + asc);
  const [out, o] = tile(w, h, font, ls);
  // 1. the shadow the raised figure casts down onto the field
  o.drawImage(tint(mask, tone.shadow, 0, sh), 0, 0);
  // 2. ink in the counters only
  const [cc, cg] = tile(w, h, font, ls);
  cg.putImageData(countersOf(gx.getImageData(0, 0, w, h).data, w, h), 0, 0);
  o.drawImage(tint(cc, tone.counter), 0, 0);
  // 3. the raised face: the lamp falls off down it; its lower bevel turns away from the lamp
  const face = tint(mask, (fx) => {
    const fill = fx.createLinearGradient(0, pad, 0, pad + asc + desc);
    for (const [t, c] of tone.face) fill.addColorStop(t, c);
    return fill;
  });
  const fg = face.getContext('2d', { willReadFrequently: true })!;
  fg.globalCompositeOperation = 'source-atop';
  fg.globalAlpha = tone.lowA;
  fg.drawImage(tint(edgeOf(mask, -hl), tone.low), 0, 0);
  fg.globalAlpha = 1;
  if (still) {
    const grain = grainOf(still, ox, oy, w, h, Math.max(2, Math.round(px * 0.04)));
    const fd = fg.getImageData(0, 0, w, h), f = fd.data;
    for (let i = 0; i < w * h; i++) {
      if (!f[i * 4 + 3]) continue;
      const k = 1 + 1.4 * grain[i];
      f[i * 4] *= k; f[i * 4 + 1] *= k; f[i * 4 + 2] *= k;
    }
    fg.putImageData(fd, 0, 0);
  }
  o.drawImage(face, 0, 0);
  // 4. the light along the top edges
  o.drawImage(tint(edgeOf(mask, hl), tone.hi), 0, 0);
  g.drawImage(out, ox, oy);
}

/** A figure pressed into wax: the recess in blood-dark, raised over its lower lip, which faces the lamp and is lit. */
function pressed(g: G, text: string, cx: number, cy: number, px: number, unit: number) {
  g.save();
  g.font = `600 ${px}px ${FIG}`; spacing(g, -0.025 * px);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const m = g.measureText(text);
  const y = cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2 + px * 0.03;
  g.fillStyle = mixHex(BLOOD, BONE_HI, 0.62); g.fillText(text, cx, y);
  g.fillStyle = BLOOD_DARK; g.fillText(text, cx, y - Math.max(unit, px * 0.016));
  g.restore();
}

/** The lift's name stamped into the top of the rim: Martian Mono along the arc of the border, centred on the top, a
 *  recess whose lower lip is lit. The same proportion at every size (tools/gen-objects.mjs: the border's band). */
function rimName(g: G, name: string, cx: number, cy: number, box: number, kind: 'brass' | 'iron') {
  // Martian Mono, condensed, advances about 0.55 em: a long name is set smaller, never cut
  const size = Math.min(0.037, 0.88 / Math.max(1, name.length * 0.55)) * box;
  const r = 0.361 * box - size * 0.36;
  g.save();
  stretch(g, 'condensed'); spacing(g, 0);
  g.font = `560 ${size}px ${RIM}`;
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  const chars = [...name], widths = chars.map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0);
  const tone = kind === 'brass' ? { lit: mixHex(AMBER_CORE, RUST, 0.7), cut: rgba(INK, 0.86) } : { lit: rgba(BONE_HI, 0.7), cut: rgba(INK, 0.8) };
  for (const [fill, dy] of [[tone.lit, 0], [tone.cut, -Math.max(0.0018 * box, size * 0.06)]] as const) {
    g.fillStyle = fill;
    let at = -Math.PI / 2 - total / 2 / r;
    chars.forEach((ch, i) => {
      const mid = at + widths[i] / 2 / r;
      g.save();
      g.translate(cx + r * Math.cos(mid), cy + r * Math.sin(mid) + dy);
      g.rotate(mid + Math.PI / 2);
      g.fillText(ch, -widths[i] / 2, 0);
      g.restore();
      at += widths[i] / r;
    });
  }
  g.restore();
}

/** Where the still is drawn on the canvas a face is drawn on, so the struck figure takes its grain. */
export interface FaceStill { img: CanvasImageSource; x: number; y: number; size: number }
export interface FaceOptions {
  kind: MedalKind;
  /** struck in the field */
  figure?: string;
  /** stamped into the rim (brass and iron) */
  name?: string;
  /** the medal's box: its centre and its size, in the canvas's pixels */
  cx: number;
  cy: number;
  box: number;
  /** one css px in the canvas's pixels (the device pixel ratio on screen; the card's own scale on a card) */
  unit: number;
  still?: FaceStill;
}
/** What is struck into a medal, drawn over its still: the figure and the lift's name. The one way it is drawn. */
export function drawMedalFace(g: G, o: FaceOptions) {
  const css = o.box / o.unit;
  if (o.figure) {
    const px = o.box * FIELD[o.kind] * K[Math.min(5, Math.max(1, o.figure.length))];
    if (o.kind === 'seal') pressed(g, o.figure, o.cx, o.cy, px, o.unit);
    // the grain is only worth reading where it can be seen
    else relief(g, o.figure, o.cx, o.cy, px, o.unit, css, o.kind, css >= 150 ? o.still : undefined);
  }
  if (o.name && o.kind !== 'seal') rimName(g, o.name, o.cx, o.cy, o.box, o.kind);
}

/**
 * Draw a medal's face once where nobody sees it: the first face that is seen then does not pay for the code, the faces
 * and its still being made ready for drawing (about 40 ms on a phone, four times that on a slow one). The session asks
 * for it while it is quiet, so a record's medal is drawn quickly while the room dims.
 */
export async function warmMedal(kind: 'brass' | 'iron', size: number) {
  if (typeof document === 'undefined') return;
  const url = medalSrc(kind, size);
  if (!(await preloadMedal(kind, size)) || !(await medalFonts())) return;
  const img = held.get(url);
  const unit = Math.min(3, window.devicePixelRatio || 1), n = Math.round(size * unit);
  const g = document.createElement('canvas').getContext('2d');
  if (!img || !g) return;
  g.canvas.width = n; g.canvas.height = n;
  drawMedalFace(g, { kind, figure: '40', name: 'Incline', cx: n / 2, cy: n / 2, box: n, unit, still: { img, x: 0, y: 0, size: n } });
}

/** The face of one medal on screen, on its own canvas over its still, at the screen's density (three at most). */
function paint(cv: HTMLCanvasElement, im: HTMLImageElement, kind: MedalKind, figure: string, name: string, size: number) {
  const unit = Math.min(3, typeof window === 'undefined' ? 2 : window.devicePixelRatio || 1);
  const n = Math.round(size * unit);
  cv.width = n; cv.height = n;
  const g = cv.getContext('2d');
  if (!g) return;
  drawMedalFace(g, { kind, figure, name, cx: n / 2, cy: n / 2, box: n, unit: n / size, still: { img: im, x: 0, y: 0, size: n } });
}
/** after the frame now being made: work that must never hold that frame up */
const afterFrame = () => new Promise<void>((res) => {
  if (typeof requestAnimationFrame !== 'function') { res(); return; }
  requestAnimationFrame(() => setTimeout(res, 0));
});
const isCss = (a: Animation): a is CSSAnimation => 'animationName' in a;

export interface MedalProps {
  kind?: MedalKind;
  /** what is struck in the field: a weight, a count */
  figure?: string | number;
  /** the lift, stamped into the rim (brass and iron, earned) */
  name?: string;
  /** the box, in px. The object fills about four fifths of it; the rest is its own shadow. */
  size?: number;
  /** strike the medal: the page time (performance.now()) its set-down may start at, once known (see the head of this
   *  file). Read once, as the medal mounts. Omit for a medal at rest. */
  strike?: Promise<number>;
  /** as the strike is placed: the page time (performance.now()) the medal will land at, for a sound set to meet it */
  onSet?: (lands: number) => void;
  /** as the struck medal lands; `late` is how long after its landing the page got to it (ms) */
  onStrike?: (late: number) => void;
  sweep?: boolean;
  /** ms before the glint, for a medal that is not struck */
  sweepDelay?: number;
  earned?: boolean;
  /** read to assistive tech; without it the medal is decoration */
  label?: string;
  className?: string;
}

export function Medal({ kind = 'iron', figure, name, size = 96, strike, onSet, onStrike, sweep = false, sweepDelay = 0, earned = true, label, className = '' }: MedalProps) {
  const root = useRef<HTMLSpanElement>(null);
  const body = useRef<HTMLSpanElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const face = useRef<HTMLCanvasElement>(null);
  const placed = useRef(onSet);
  placed.current = onSet;
  const landed = useRef(onStrike);
  landed.current = onStrike;
  /** settles once the medal is shown: its still decoded and its face drawn */
  const shown = useRef<Promise<boolean>>(Promise.resolve(false));
  // not earned yet: the blank, unstruck (a wax seal is always a seal)
  const src = medalSrc(earned || kind === 'seal' ? kind : 'blank', size);
  const text = earned && figure != null ? figureText(figure) : '';
  const rim = earned && kind !== 'seal' && name ? name : '';
  const struck = strike != null && earned;

  // The medal shows once its still is decoded and its face is drawn, and not a frame before: the figure must never
  // stand without its coin. A medal with nothing struck into it (the blank, the seal's mark) whose still was decoded
  // before shows with the first frame. A face is drawn in a task of its own after the frame being made, so a page with
  // several medals never holds a frame up, and a struck medal is drawn while the room dims, before its set-down.
  useLayoutEffect(() => {
    const el = root.current, im = img.current, cv = face.current;
    if (!el || !im) return;
    let dead = false;
    const show = () => { if (!dead) el.dataset.ready = ''; return !dead; };
    const decodedNow = ready.has(src) && im.complete && im.naturalWidth > 0;
    if (decodedNow && !(text || rim)) {
      shown.current = Promise.resolve(show());
      return () => { dead = true; };
    }
    shown.current = (async () => {
      const ok = decodedNow ? true : await decodeStill(im, src);
      if (!ok || dead) return false;
      if (cv && (text || rim)) {
        await medalFonts();
        await afterFrame();
        if (dead) return false;
        paint(cv, im, kind, text, rim, size);
      }
      return show();
    })();
    return () => { dead = true; };
  }, [src, text, rim, size, kind]);

  // The strike: held on its first frame (dark, raised, a little large) until the medal is shown and its moment has
  // come, then set down. It is placed on the page's clock (the animations' start time), so the set-down plays on time
  // on the compositor even when the page is busy as it falls due; the glint is placed on the same clock, at the landing.
  useLayoutEffect(() => {
    const el = root.current, b = body.current;
    if (!struck || !el || !b || reducedMotion()) return;
    const drop = b.animate(SET_DOWN.frames, { duration: ms.slow, easing: 'linear', fill: 'both' });
    const fade = b.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.fast, easing: cssEase('weight'), fill: 'both' });
    drop.pause();
    fade.pause();
    let dead = false, land = 0;
    const place = (at: number) => {
      const lands = at + STRIKE_LANDS;
      placed.current?.(lands);
      el.dataset.sweep = '';
      if (typeof el.getAnimations === 'function') for (const a of el.getAnimations({ subtree: true })) if (isCss(a) && a.animationName === 'medal-sweep') startAt(a, lands);
      land = window.setTimeout(() => { if (!dead) landed.current?.(Math.max(0, performance.now() - lands)); }, Math.max(0, lands - performance.now()));
    };
    void Promise.all([strike, shown.current]).then(([due, ok]) => {
      if (dead || !ok) return;
      // its moment, or now when it is late: never in the past
      if (due > performance.now() + 4) {
        startAt(drop, due); startAt(fade, due);
        place(due);
        return;
      }
      drop.play(); fade.play();
      void drop.ready.then(() => { if (!dead) place(drop.startTime == null ? performance.now() : Number(drop.startTime)); });
    });
    return () => { dead = true; clearTimeout(land); drop.cancel(); fade.cancel(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const style = (struck ? { '--medal': `${size}px`, '--medal-sweep-dur': 'var(--dur-cinematic)' } : { '--medal': `${size}px`, '--medal-sweep-at': `${sweepDelay}ms` }) as unknown as CSSProperties;
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <span ref={root} className={`medal ${earned ? '' : 'is-blank'} ${className}`} data-kind={kind} data-sweep={sweep && !struck && earned ? '' : undefined} style={style} {...a11y}>
      <span ref={body} className="medal-body">
        <img ref={img} className="medal-still" src={src} alt="" width={size} height={size} decoding="sync" draggable={false} />
        {(text || rim) && <canvas ref={face} className="medal-face" aria-hidden="true" />}
        {!text && kind === 'seal' && <span className="medal-mark" aria-hidden="true"><i /></span>}
        {earned && kind !== 'seal' && <span className="medal-sweep"><i /></span>}
      </span>
    </span>
  );
}
