// The wall renderer: raw WebGL on one canvas, at most about 0.6 megapixels and 30 frames a second.
// It draws while the page is visible and something is alive (breath, dust, a flicker, a scene easing in),
// and it draws exactly one frame per change when the room has to hold still (reduced motion, Save-Data,
// the app's own battery and data settings, a battery under a fifth, or a device that cannot keep up).
// A browser that would draw it in software is refused outright (failIfMajorPerformanceCaveat): the still in
// index.ts takes over there, so a phone without a usable graphics chip never pays for a full-screen shader.
import { ease, ms } from '../motion/tokens';
import { attach, onGyro } from './gyro';
import { type Dip, type Scene, OPEN_CONE, SCENE_KEYS, SCENES, dipAllowed, nextFlickerIn, planFlicker, relights, sceneForPath } from './scenes';
import { FRAG, VERT } from './shader';

export type Pulse = 'flicker' | 'surge' | 'dim' | 'restore' | 'leak';

const MAX_PIXELS = 600_000;
const FRAME = 1000 / 30;
/** a slow device: the average frame over one second is longer than this */
const SLOW_MS = 24;
// the shader's four texture units: the concrete pair (the one wall every scene stands on), then the brick pair, which
// no scene asks for any more (scenes.ts) and is never fetched: its units keep their one flat texel
const TEX = ['wall-concrete-albedo', 'wall-concrete-normal', 'wall-brick-albedo', 'wall-brick-normal'];
const DIM = 0.34;
/** QA captures (qa/*.mjs) run on a software renderer and still need the live wall with every pulse: they set this key. */
const QA = (() => { try { return localStorage.getItem('tempo.qa.softgl') === '1'; } catch { return false; } })();

// ---------- curves (ease.weight from the motion tokens) ----------
const bezier = ([x1, y1, x2, y2]: readonly number[]) => (x: number) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 6; i++) {
    const u = 1 - t;
    const fx = 3 * x1 * t * u * u + 3 * x2 * t * t * u + t * t * t - x;
    const dx = 3 * x1 * u * (1 - 3 * t) + 3 * x2 * t * (2 - 3 * t) + 3 * t * t;
    t -= fx / (dx || 1e-6);
  }
  t = Math.min(1, Math.max(0, t));
  const u = 1 - t;
  return 3 * y1 * t * u * u + 3 * y2 * t * t * u + t * t * t;
};
const weight = bezier(ease.weight);
const lift = bezier(ease.lift);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const now = () => performance.now();

// ---------- state that outlives the canvas (set before it mounts, kept across remounts) ----------
let path: string | null = null;
let over: Partial<Scene> = {};
/** the scene being eased: from -> to over `span` ms starting at `t0`; the material (concrete or brick) over `matSpan` */
const cur = SCENE_KEYS.map((k) => SCENES.today[k]);
let from = cur.slice(), to = cur.slice(), t0 = -1e9, span = 1, matSpan = 1;
/** the change moves the lamp to another part of the room: it goes down where it hangs and comes up where it hangs next
 *  (relit), rather than swinging through the page */
let relit = false;
const Y = SCENE_KEYS.indexOf('y'), CONE = SCENE_KEYS.indexOf('cone'), LEVEL = SCENE_KEYS.indexOf('level');
/** the share of a relight spent going down (on lift, quick); the rest is the lamp coming up (on weight) */
const DOWN = 0.25;
let dimFrom = 1, dimTo = 1, dimT0 = -1e9, dimSpan = 1;
let surgeAt = -1e9, leakAt = -1e9, lastDip = -1e9, nextFlicker = 0;
let dips: Dip[] = [];
/** the app's own settings ask for a still room */
let calm = false;
/** the device could not keep up */
let slow = false;
let tilt = false, tiltX = 0, tiltY = 0;
let offGyro: (() => void) | null = null;
let live: { wake: () => void } | null = null;
const stat = { frames: 0, ms: 0, slow: false, still: false, running: false, textures: 0, px: 0 };
// whoever stands in for the canvas (the still) follows the route and the dimmed rest through these
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
export function subscribe(fn: () => void): () => void { subs.add(fn); return () => { subs.delete(fn); }; }
export const currentPath = () => path;
/** where the room's level is headed: 1, or the dimmed rest */
export const dimLevel = () => dimTo;

const target = (): Scene => ({ ...sceneForPath(path ?? '/'), ...over });
const motion = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const reduced = () => !!motion?.matches;
const saveData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
// low power: where the browser reports the battery, the room holds still under a fifth of a charge unless plugged in
let lowPower = false;
type Battery = { level: number; charging: boolean; addEventListener: (t: string, f: () => void) => void };
if (typeof navigator !== 'undefined') {
  void (navigator as Navigator & { getBattery?: () => Promise<Battery> }).getBattery?.().then((b) => {
    const read = () => { const low = b.level <= 0.2 && !b.charging; if (low !== lowPower) { lowPower = low; live?.wake(); } };
    read();
    b.addEventListener('levelchange', read);
    b.addEventListener('chargingchange', read);
  }).catch(() => { /* not reported here */ });
}
/** one still frame per change, then stop */
const still = () => calm || slow || lowPower || reduced() || saveData();

function aim(msSpan: number) {
  const t = now(), s = target();
  for (let i = 0; i < cur.length; i++) from[i] = cur[i];
  to = SCENE_KEYS.map((k) => s[k]);
  // the light eases over msSpan; the wall's own material changes as a quick fade of its texture layers (base), so a
  // new page's wall reads as the light changing on it, never as a second picture dissolving in
  t0 = t; span = msSpan; matSpan = Math.min(msSpan, ms.base);
  // A lamp that moves to another part of the room (into or out of the session, whose bare bulb hangs low behind the
  // numerals) is not swung through the page: carried through it, the pool would pass under the content and, with a
  // shade, leave the place under the new lamp darker than its sides until the very end, the inverse of a lamp coming
  // up. It goes down where it hangs and comes up where it hangs next, so the light under it rises from its centre.
  relit = relights({ y: from[Y], cone: from[CONE] }, { y: to[Y], cone: to[CONE] });
  live?.wake();
}

/**
 * The route changed. Clears anything set by hand for the last screen (a dimmed rest, a leak). App.tsx calls it once
 * the cut that changed the page is over: the wall holds still under the edge (DESIGN.md section 6) and changes after.
 */
export function setPath(next: string) {
  if (next === path) return;
  if (path !== null) { over = {}; dimFrom = dimTo = 1; leakAt = -1e9; }
  path = next;
  aim(ms.cinematic);
  tell();
}

/** Override parts of the current scene (eased over `msSpan`); `null` drops every override. They last until the route changes. */
export function set(part: Partial<Scene> | null, msSpan: number = ms.cinematic) {
  over = part ? { ...over, ...part } : {};
  aim(msSpan);
}

export function pulse(kind: Pulse) {
  const t = now();
  if (kind === 'dim' || kind === 'restore') {
    dimFrom = dimNow(t); dimTo = kind === 'dim' ? DIM : 1; dimT0 = t; dimSpan = kind === 'dim' ? ms.cinematic : ms.slow;
    if (kind === 'restore' && !still()) surgeAt = t;
    tell();
  } else if (still()) return; // the rest are movement: a still room skips them
  else if (kind === 'flicker') { if (dipAllowed(lastDip, t)) { lastDip = t; dips = dips.filter((d) => t - d.at < 1000); dips.push({ at: t, depth: 0.42 }); } }
  else if (kind === 'surge') surgeAt = t;
  else leakAt = t;
  live?.wake();
}

export function setCalm(v: boolean) { calm = v; live?.wake(); }
/** Something opaque covers the whole wall (the Cold Open's gate): draw nothing until it lets go. */
let covered = false;
export function hold(v: boolean) { covered = v; if (!v) live?.wake(); }
export function setTilt(v: boolean) {
  tilt = v;
  if (v && !offGyro) { attach(); offGyro = onGyro((yaw, pitch) => { tiltX = clamp(yaw, -12, 12); tiltY = clamp(pitch, -12, 12); }); }
  if (!v && offGyro) { offGyro(); offGyro = null; tiltX = tiltY = 0; }
}
export const stats = () => ({ ...stat });

const dimNow = (t: number) => dimFrom + (dimTo - dimFrom) * weight((t - dimT0) / dimSpan);
/** a quick dip: down in `instant`, back in `fast` */
const dipNow = (t: number) => {
  let v = 0;
  for (const d of dips) {
    const u = t - d.at;
    if (u > 0 && u < ms.instant + ms.fast) v = Math.max(v, d.depth * (u < ms.instant ? u / ms.instant : 1 - weight((u - ms.instant) / ms.fast)));
  }
  return v;
};
const surgeNow = (t: number) => { const u = t - surgeAt; return u < 0 || u > ms.cinematic ? 0 : 0.3 * Math.min(1, u / ms.instant) * (1 - weight(u / ms.cinematic)); };
/** the leak: up in `base`, held, then a long way down */
const leakNow = (t: number) => {
  const u = t - leakAt, hold = ms.base + 700, tail = ms.cinematic * 2;
  return u < 0 || u > hold + tail ? 0 : u < hold ? weight(u / ms.base) : 1 - weight((u - hold) / tail);
};

/** Start drawing on a canvas. Returns a stop function. `fail` is called if WebGL is missing or its context is lost. */
export function start(canvas: HTMLCanvasElement, fail: () => void): () => void {
  const ctx = canvas.getContext('webgl', {
    alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power',
    failIfMajorPerformanceCaveat: !(import.meta.env.DEV || QA),
  });
  if (!ctx) { fail(); return () => {}; }
  const gl: WebGLRenderingContext = ctx;
  // Some browsers hand out a software renderer without calling it a caveat. Name it and refuse it the same way.
  if (!(import.meta.env.DEV || QA)) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const who = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(who)) { gl.getExtension('WEBGL_lose_context')?.loseContext(); fail(); return () => {}; }
  }

  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { if (import.meta.env.DEV) console.warn('ambient:', gl.getProgramInfoLog(prog)); fail(); return () => {}; }
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uRes = U('uRes'), uView = U('uView'), uLamp = U('uLamp'), uLight = U('uLight'), uMat = U('uMat'), uTime = U('uTime');

  // four textures; until a file arrives each is one flat texel
  const loaded = [false, false, false, false];
  const asked = [false, false];
  /** when each material's pair finished loading (its fade-in starts there) */
  const fadeAt = [1e12, 1e12];
  ['uA0', 'uN0', 'uA1', 'uN1'].forEach((n, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([128, 128, 255]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.uniform1i(U(n), i);
  });

  let dead = false, raf = 0, hidden = document.hidden, seen = true, drawn = false;
  let w = 0, h = 0, k = 1, dirty = true;
  let last = 0, scroll = 0, gx = 0, gy = 0, born = 0;
  // the frame-time probe: 800 ms of every frame, twice if the first looks slow
  let probeAt = 0, probeN = 0, probeT = 0, strikes = 0, probed = QA;
  // frames this device cannot draw: gaps of a quarter second in a row, or draw calls that block the page
  let stalls = 0, heavy = 0;

  async function load(i: number) {
    const url = `${import.meta.env.BASE_URL}assets/iron/${TEX[i]}.webp`;
    let blob: Blob | undefined, store: Cache | undefined;
    try { store = await caches.open('iron-wall-1'); blob = await (await store.match(url))?.blob(); } catch { /* no cache storage here */ }
    if (!blob) {
      const r = await fetch(url);
      if (!r.ok) return;
      try { void store?.put(url, r.clone()); } catch { /* full or private */ }
      blob = await r.blob();
    }
    const img = await createImageBitmap(blob);
    if (dead) return;
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    img.close();
    loaded[i] = true;
    stat.textures++;
    const m = i >> 1;
    if (loaded[m * 2] && loaded[m * 2 + 1]) { fadeAt[m] = now(); wake(); }
  }
  /** fetch a material's pair once; the wall stays a plain lit gradient if it cannot be had */
  function want(m: number) {
    if (asked[m] || !drawn) return;
    asked[m] = true;
    void load(m * 2).catch(() => {});
    void load(m * 2 + 1).catch(() => {});
  }

  function size() {
    const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight;
    const s = Math.min(devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (cw * ch)));
    const pw = Math.max(1, Math.round(cw * s)), ph = Math.max(1, Math.round(ch * s));
    if (pw !== canvas.width || ph !== canvas.height) { canvas.width = pw; canvas.height = ph; gl.viewport(0, 0, pw, ph); }
    w = cw; h = ch; k = cw / pw; dirty = false;
    stat.px = pw * ph;
  }

  function draw(t: number, hold: boolean) {
    if (dirty) size();
    // the scene (index 0 is the material, on its own shorter clock)
    const u = (t - t0) / span;
    if (relit && !hold && u < 1) {
      // down where it hangs (lift), then up where it hangs next (weight): never carried through the page
      const down = u < DOWN;
      for (let i = 0; i < cur.length; i++) cur[i] = down ? from[i] : to[i];
      cur[LEVEL] = down ? from[LEVEL] * (1 - lift(u / DOWN)) : to[LEVEL] * weight((u - DOWN) / (1 - DOWN));
    } else {
      const e = hold ? 1 : weight(u), em = hold ? 1 : weight((t - t0) / matSpan);
      for (let i = 0; i < cur.length; i++) cur[i] = from[i] + (to[i] - from[i]) * (i === 0 ? em : e);
    }
    const [mat, x, y, reach, coneDeg, level, core, leak] = cur;
    // life
    const sec = hold ? 20 : (t - born) / 1000;
    const breath = hold ? 1 : 1 + 0.034 * Math.sin(sec * (Math.PI / 4)) + 0.012 * Math.sin(sec * 2.1);
    const lvl = level * (hold ? dimTo : dimNow(t)) * breath * (1 - (hold ? 0 : dipNow(t))) * (1 + (hold ? 0 : surgeNow(t)));
    // parallax: the lamp lifts away as the page scrolls, and leans with the phone
    const sy = hold ? 0 : window.scrollY;
    scroll += (sy - scroll) * (hold ? 1 : 0.22);
    gx += ((tilt ? tiltX : 0) - gx) * 0.1; gy += ((tilt ? tiltY : 0) - gy) * 0.1;
    const lx = x * w + gx * 2.5, ly = y * h - Math.min(scroll * 0.18, h * 0.1) + gy * 2;
    const r = reach * h;
    const open = coneDeg >= OPEN_CONE, ang = coneDeg * (Math.PI / 180), soft = 15 * (Math.PI / 180);
    // a slow device gets the material in one frame, not eased over a dozen it cannot afford
    const fade = (m: number) => (slow ? (t >= fadeAt[m] ? 1 : 0) : weight((t - fadeAt[m]) / ms.slow));
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform3f(uView, w, h, k);
    gl.uniform4f(uLamp, lx, ly, r * 0.5, r);
    gl.uniform4f(uLight, lvl, open ? -3 : Math.cos(ang + soft), open ? -2 : Math.cos(Math.max(0, ang - soft)), core);
    gl.uniform4f(uMat, mat, fade(0), fade(1), clamp(leak + (hold ? 0 : leakNow(t)), 0, 1));
    gl.uniform3f(uTime, sec, scroll * 0.1, 0.16);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (!drawn) { drawn = true; canvas.style.opacity = '1'; }
    stat.frames++;
    // the material: concrete, the one wall (its pair is fetched once, after the first frame has landed)
    want(0);
  }

  /** is anything still easing that a still room must finish (a material fading in)? */
  const settling = (t: number) => !slow && fadeAt.some((f) => t >= f && t < f + ms.slow);

  function frame(t: number) {
    raf = 0;
    if (dead || hidden || covered || !seen) { stat.running = false; return; }
    const hold = still();
    stat.still = hold;
    if (hold) { // one frame per change; a material fading in is the one thing a still room finishes
      draw(t, true);
      if (settling(t)) raf = requestAnimationFrame(frame); else stat.running = false;
      return;
    }
    const probing = !probed && t >= probeAt;
    if (probing || t - last >= FRAME - 4) {
      const gap = t - last;
      last = t;
      if (probing) probe(t, gap);
      // the next unprompted flicker
      if (t >= nextFlicker) {
        if (nextFlicker) { const plan = planFlicker(t, lastDip, Math.random); dips = dips.filter((d) => t - d.at < 1000).concat(plan); lastDip = plan[plan.length - 1].at; }
        nextFlicker = t + nextFlickerIn(Math.random);
      }
      const c0 = now();
      draw(t, false);
      // a draw call that holds the page for 50 ms is a long task: two of them and the room holds still
      if (!QA && now() - c0 > 50 && ++heavy >= 2) { probed = true; slow = stat.slow = true; }
    }
    stat.running = true;
    raf = requestAnimationFrame(frame);
  }

  function probe(t: number, gap: number) {
    if (gap > 250) { // a stall: restart, unless it keeps happening, which means the stall is ours
      if (probeT && ++stalls >= 3) { probed = true; slow = stat.slow = true; return; }
      probeT = t; probeN = 0; return;
    }
    if (!probeT) { probeT = t; probeN = 0; return; }
    stalls = 0;
    probeN++;
    if (t - probeT < 800) return;
    stat.ms = Math.round(((t - probeT) / probeN) * 10) / 10;
    if (stat.ms > SLOW_MS && ++strikes < 2) { probeT = 0; probeAt = t + 1500; return; } // look once more before giving up
    probed = true;
    if (stat.ms > SLOW_MS) { slow = stat.slow = true; }
  }

  function wake() { if (!raf && !dead && !hidden && !covered && seen) raf = requestAnimationFrame(frame); }

  const onVis = () => { hidden = document.hidden; if (!hidden) { last = 0; probeT = 0; wake(); } };
  const onSize = () => { dirty = true; wake(); };
  const onLost = (ev: Event) => { ev.preventDefault(); stop(); fail(); };
  const io = new IntersectionObserver((es) => { seen = es[es.length - 1].isIntersecting; if (seen) wake(); });
  io.observe(canvas);
  document.addEventListener('visibilitychange', onVis);
  addEventListener('resize', onSize, { passive: true });
  canvas.addEventListener('webglcontextlost', onLost);
  motion?.addEventListener?.('change', wake);

  function stop() {
    if (dead) return;
    dead = true;
    cancelAnimationFrame(raf);
    io.disconnect();
    document.removeEventListener('visibilitychange', onVis);
    removeEventListener('resize', onSize);
    canvas.removeEventListener('webglcontextlost', onLost);
    motion?.removeEventListener?.('change', wake);
    if (live === api) live = null;
    stat.running = false;
  }

  const api = { wake };
  live = api;
  born = now();
  probeAt = born + 1200;
  // land on the current scene without easing in from Today
  const s = target();
  SCENE_KEYS.forEach((key, i) => { cur[i] = from[i] = to[i] = s[key]; });
  wake();
  return stop;
}
