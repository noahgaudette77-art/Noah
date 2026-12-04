// Iron Room surface kit: tiling textures, ink blooms, a light leak and three hero video loops.
// Everything lands in public/assets/iron/ (never wall-*.webp: those belong to another generator).
//
// Usage: node tools/gen-iron-assets.mjs tex | ink | leak | lamp | embers | leakloop | credits | all
//        FORCE=1 node tools/gen-iron-assets.mjs <job>          redo the free post-processing from the kept originals
//        RETAKE=<asset-id> node tools/gen-iron-assets.mjs <job> pay for one more take of that asset (3 at most)
//
// Free: steel, paper, dust, the light leak, loop-embers and loop-leak are procedural (seeded, so reruns are
// identical); concrete-fine is a Poly Haven CC0 scan. Paid (fal.ai, FAL_KEY from the environment, never printed):
// three ink plates and the lamp still (IMG), and one image-to-video clip for loop-lamp (VID).
// This script stops before its own fal.ai spend (the "iron-" rows in COSTS.md) would pass IRON_BUDGET.
// Originals are kept in tools/.raw/iron (gitignored). No text, logos or likenesses in any prompt or output.
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, RAW, ROOT, canTake, download, ensureDir, falBudget, fetchJson, key, logCost, manifest, record, sleep, takes } from './lib.mjs';

const OUT = ensureDir(join(ASSETS, 'iron'));
const RAWD = ensureDir(join(RAW, 'iron'));
const FORCE = process.env.FORCE === '1';
const IRON_BUDGET = 4.0;
const ff = (...a) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'pipe', maxBuffer: 1 << 28 });
const size = (f) => statSync(f).size;
const kb = (f) => `${(size(f) / 1024).toFixed(0)} KB`;
const need = (f) => FORCE || !existsSync(f);

// ---------- the locked palette (DESIGN.md section 1) ----------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const P = {
  soot: hex('#0D0B09'), pit: hex('#1A1714'), iron: hex('#2A2622'), bone: hex('#EEE9DE'), bone2: hex('#E2DBCC'),
  amber: hex('#FF9A2E'), amberCore: hex('#FFD45A'), amberDeep: hex('#9A3D14'),
  blood: hex('#B3121B'), bloodDeep: hex('#8A0611'), bloodDark: hex('#4A0006'), cut: hex('#FF2A2F'),
};
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** colour ramp: stops = [[t, [r,g,b]], ...] sorted by t; returns [r,g,b] */
function ramp(stops, t) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i][0]) {
      const [t0, c0] = stops[i - 1], [t1, c1] = stops[i], k = (t - t0) / (t1 - t0);
      return [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k];
    }
  }
  return stops[stops.length - 1][1];
}

// ---------- seeded noise that tiles ----------
function rng(seed) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const gauss = (r) => (r() + r() + r() + r() - 2) * 1.732; // ~N(0,1)
function white(n, r) { const a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = gauss(r); return a; }
/** periodic value noise, f cells across n pixels */
function lattice(n, f, r) {
  const g = new Float32Array(f * f); for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1;
  const a = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const v = (y / n) * f, y0 = Math.floor(v), ty = v - y0, sy = ty * ty * (3 - 2 * ty), ya = y0 % f, yb = (y0 + 1) % f;
    for (let x = 0; x < n; x++) {
      const u = (x / n) * f, x0 = Math.floor(u), tx = u - x0, sx = tx * tx * (3 - 2 * tx), xa = x0 % f, xb = (x0 + 1) % f;
      const top = g[ya * f + xa] + (g[ya * f + xb] - g[ya * f + xa]) * sx, bot = g[yb * f + xa] + (g[yb * f + xb] - g[yb * f + xa]) * sx;
      a[y * n + x] = top + (bot - top) * sy;
    }
  }
  return a;
}
function fbm(n, f0, oct, r, gain = 0.5) {
  const a = new Float32Array(n * n); let amp = 1;
  for (let o = 0, f = f0; o < oct; o++, f *= 2, amp *= gain) { const l = lattice(n, f, r); for (let i = 0; i < a.length; i++) a[i] += l[i] * amp; }
  return a;
}
/** box blur with wrap-around, radius rx / ry in pixels, `passes` times (3 passes is close to a gaussian) */
function blurWrap(src, n, rx, ry, passes = 2) {
  let a = src;
  for (let p = 0; p < passes; p++) {
    if (rx > 0) {
      const b = new Float32Array(n * n), w = 2 * rx + 1;
      for (let y = 0; y < n; y++) {
        let s = 0; const o = y * n;
        for (let k = -rx; k <= rx; k++) s += a[o + ((k + n * 8) % n)];
        for (let x = 0; x < n; x++) { b[o + x] = s / w; s += a[o + ((x + rx + 1) % n)] - a[o + ((x - rx + n * 8) % n)]; }
      }
      a = b;
    }
    if (ry > 0) {
      const b = new Float32Array(n * n), w = 2 * ry + 1;
      for (let x = 0; x < n; x++) {
        let s = 0;
        for (let k = -ry; k <= ry; k++) s += a[((k + n * 8) % n) * n + x];
        for (let y = 0; y < n; y++) { b[y * n + x] = s / w; s += a[((y + ry + 1) % n) * n + x] - a[((y - ry + n * 8) % n) * n + x]; }
      }
      a = b;
    }
  }
  return a;
}
/** zero mean, unit deviation */
function unit(a) {
  let m = 0; for (const v of a) m += v; m /= a.length;
  let s = 0; for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) || 1;
  const b = new Float32Array(a.length); for (let i = 0; i < a.length; i++) b[i] = (a[i] - m) / s; return b;
}
/** field v (about -3..3) to an RGB buffer: base colour scaled by 1 + k*v, mean pinned to the base colour */
function tone(v, base, k) {
  const n = v.length, out = Buffer.alloc(n * 3), mean = [0, 0, 0], f = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { const x = base[c] * (1 + k * v[i]); f[i * 3 + c] = x; mean[c] += x; }
  for (let c = 0; c < 3; c++) mean[c] = base[c] - mean[c] / n;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = clamp(Math.round(f[i * 3 + c] + mean[c]), 0, 255);
  return out;
}
/** write a webp under `max` bytes: lossless when that fits (opt in with 0 as the first quality), else stepping the quality down */
async function webpFit(make, dst, max, qualities = [0, 96, 92, 88, 84, 78, 72, 66, 60, 54, 48]) {
  for (const q of qualities) {
    await make().webp(q === 0 ? { lossless: true, effort: 6 } : { quality: q, alphaQuality: Math.min(100, q + 8), effort: 6, smartSubsample: true }).toFile(dst);
    if (size(dst) <= max) return q === 0 ? 'lossless' : q;
  }
  throw new Error(`${dst} does not fit ${max} bytes`);
}
const rawImg = (buf, n, ch = 3, h = n) => sharp(buf, { raw: { width: n, height: h, channels: ch } });

// ---------- 1. tiling textures (512 px) ----------
const N = 512;

/** Dark brushed steel: one-pixel horizontal grain at three lengths. Average is --iron, so it can replace the fill. */
async function steel() {
  const dst = join(OUT, 'steel-brushed.webp');
  if (!need(dst)) return console.log('skip steel-brushed');
  const r = rng(1201);
  const long = unit(blurWrap(white(N, r), N, 110, 0, 2)), mid = unit(blurWrap(white(N, r), N, 22, 0, 2)), fine = unit(blurWrap(white(N, r), N, 4, 0, 1));
  const drift = unit(fbm(N, 2, 2, r));
  const v = new Float32Array(N * N);
  for (let i = 0; i < v.length; i++) v[i] = 0.62 * long[i] + 0.42 * mid[i] + 0.3 * fine[i] + 0.1 * drift[i];
  // a few longer hairline scratches, lighter than the grain
  for (let s = 0; s < 26; s++) {
    const y = Math.floor(r() * N), x0 = Math.floor(r() * N), len = 40 + Math.floor(r() * 260), a = 0.5 + r() * 1.1;
    for (let k = 0; k < len; k++) { const e = Math.sin((k / len) * Math.PI); v[y * N + ((x0 + k) % N)] += a * e; }
  }
  const soft = blurWrap(v, N, 1, 0, 1); // take the digital edge off along the grain only
  const q = await webpFit(() => rawImg(tone(unit(soft), P.iron, 0.085), N), dst, 90_000);
  record('iron-steel-brushed', { tool: 'procedural (sharp)', file: 'assets/iron/steel-brushed.webp', bytes: size(dst), quality: q, cost: 'free' });
  console.log('steel-brushed', kb(dst));
}

/** Uncoated bone stock: soft mottling, tooth, a scatter of fibres and two faint tide marks. Average is --bone. */
async function paper() {
  const dst = join(OUT, 'paper-bone.webp');
  if (!need(dst)) return console.log('skip paper-bone');
  const r = rng(3307);
  const cloud = unit(fbm(N, 3, 4, r)), tooth = unit(blurWrap(white(N, r), N, 1, 1, 1));
  const v = new Float32Array(N * N);
  for (let i = 0; i < v.length; i++) v[i] = 0.55 * cloud[i] + 0.5 * tooth[i];
  // tide marks: an irregular outline of which only an arc dried hard enough to show; crisp outside, soft inside
  const marks = [{ cx: 168, cy: 322, R: 74, depth: 1.25, at: 2.2, arc: 0.55 }, { cx: 402, cy: 96, R: 27, depth: 0.9, at: 5.1, arc: 0.8 }];
  for (const m of marks) {
    const h = [2, 3, 4, 5, 6, 8, 11].map((k) => ({ k, a: (0.03 + r() * 0.1) / Math.sqrt(k - 1), p: r() * 6.283 }));
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let dx = x - m.cx, dy = y - m.cy; dx -= Math.round(dx / N) * N; dy -= Math.round(dy / N) * N;
      const rho = Math.hypot(dx, dy); if (rho > m.R * 1.6) continue;
      const th = Math.atan2(dy, dx); let edge = m.R; for (const e of h) edge += m.R * e.a * Math.cos(e.k * th + e.p);
      const t = rho - edge, show = smooth(1 - m.arc * 2, 1 - m.arc * 0.6, Math.cos(th - m.at));
      v[y * N + x] -= m.depth * (0.1 * smooth(4, -14, t) + show * (t < 0 ? Math.exp(-((t / 4) ** 2)) : Math.exp(-((t / 1) ** 2))));
    }
  }
  const base = rawImg(tone(v, P.bone, 0.0085), N);
  // fibres: short hairs, most a shade darker than the stock, a few lighter; each drawn at the wrapped offsets too
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}" viewBox="0 0 ${N} ${N}" fill="none" stroke-linecap="round">`;
  for (let i = 0; i < 84; i++) {
    const x = r() * N, y = r() * N, len = 3 + r() ** 2 * 15, ang = r() * 6.283, bend = (r() - 0.5) * len * 0.45;
    const ex = Math.cos(ang) * len, ey = Math.sin(ang) * len, mx = ex / 2 - Math.sin(ang) * bend, my = ey / 2 + Math.cos(ang) * bend;
    const light = r() < 0.3, col = light ? '#FFFAF0' : '#B7AD98', op = (light ? 0.4 : 0.1) + r() * (light ? 0.3 : 0.14), w = 0.35 + r() * 0.35;
    for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) {
      if (x + ox < -40 || x + ox > N + 40 || y + oy < -40 || y + oy > N + 40) continue;
      svg += `<path d="M${(x + ox).toFixed(1)} ${(y + oy).toFixed(1)}q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${col}" stroke-opacity="${op.toFixed(2)}" stroke-width="${w.toFixed(2)}"/>`;
    }
  }
  svg += '</svg>';
  const flat = await base.composite([{ input: Buffer.from(svg) }]).removeAlpha().raw().toBuffer();
  // pin the average back to bone after the fibres
  const mean = [0, 0, 0]; for (let i = 0; i < flat.length; i += 3) for (let c = 0; c < 3; c++) mean[c] += flat[i + c];
  for (let i = 0; i < flat.length; i += 3) for (let c = 0; c < 3; c++) flat[i + c] = clamp(Math.round(flat[i + c] + P.bone[c] - mean[c] / (N * N)), 0, 255);
  const q = await webpFit(() => rawImg(flat, N), dst, 90_000);
  record('iron-paper-bone', { tool: 'procedural (sharp)', file: 'assets/iron/paper-bone.webp', bytes: size(dst), quality: q, cost: 'free' });
  console.log('paper-bone', kb(dst));
}

/** Fine dark cast concrete from a Poly Haven CC0 scan, flattened so the tile never reads, graded to --pit. */
const CONCRETE = 'hangar_concrete_floor';
async function concrete() {
  const dst = join(OUT, 'concrete-fine.webp');
  if (!need(dst)) return console.log('skip concrete-fine');
  const UA = { 'User-Agent': 'iron-room-build/1.0' };
  const src = join(RAWD, `${CONCRETE}_diff_1k.jpg`);
  const info = await fetchJson(`https://api.polyhaven.com/info/${CONCRETE}`, { headers: UA });
  if (!existsSync(src)) {
    const files = await fetchJson(`https://api.polyhaven.com/files/${CONCRETE}`, { headers: UA });
    await download(files.Diffuse['1k'].jpg.url, src);
  }
  const g = await sharp(src).resize(N, N, { kernel: 'lanczos3' }).greyscale().raw().toBuffer();
  const f = Float32Array.from(g);
  const low = blurWrap(f, N, 40, 40, 2); // lift out the broad stains: they are what makes a tile repeat visibly
  const v = new Float32Array(N * N); for (let i = 0; i < v.length; i++) v[i] = f[i] - 0.8 * low[i];
  const u = unit(v); for (let i = 0; i < u.length; i++) u[i] = clamp(u[i], -3.2, 2.4); // pits stay, glints go
  const q = await webpFit(() => rawImg(tone(unit(u), P.pit, 0.12), N), dst, 90_000);
  record('iron-concrete-fine', { tool: 'Poly Haven (CC0) + sharp', source: `https://polyhaven.com/a/${CONCRETE}`, name: info.name, authors: Object.keys(info.authors ?? {}), license: 'CC0', file: 'assets/iron/concrete-fine.webp', bytes: size(dst), quality: q, cost: 'free' });
  console.log('concrete-fine', kb(dst));
}

/** Sparse dust on transparent: sharp specks, a few soft out-of-focus motes and hairs. Bone, alpha only. */
async function dust() {
  const dst = join(OUT, 'dust.webp');
  if (!need(dst)) return console.log('skip dust');
  const r = rng(907), a = new Float32Array(N * N);
  const splat = (cx, cy, s, amp) => {
    const R = Math.ceil(s * 3);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const px = (Math.round(cx) + x + N * 4) % N, py = (Math.round(cy) + y + N * 4) % N;
      const dx = Math.round(cx) + x - cx, dy = Math.round(cy) + y - cy;
      a[py * N + px] += amp * Math.exp(-(dx * dx + dy * dy) / (2 * s * s));
    }
  };
  for (let i = 0; i < 64; i++) splat(r() * N, r() * N, 0.45 + r() ** 2 * 1.2, 0.18 + r() * 0.5); // specks
  for (let i = 0; i < 7; i++) splat(r() * N, r() * N, 4.5 + r() * 5, 0.045 + r() * 0.05); // soft motes
  for (let i = 0; i < 4; i++) { // hairs
    let x = r() * N, y = r() * N, ang = r() * 6.283; const len = 16 + r() * 30, amp = 0.08 + r() * 0.1, curl = (r() - 0.5) * 0.045;
    for (let k = 0; k < len; k += 0.5) { splat(x, y, 0.5, amp * 0.5 * Math.sin((k / len) * Math.PI)); x += Math.cos(ang) * 0.5; y += Math.sin(ang) * 0.5; ang += curl * 0.5; }
  }
  const out = Buffer.alloc(N * N * 4);
  for (let i = 0; i < N * N; i++) { out[i * 4] = P.bone[0]; out[i * 4 + 1] = P.bone[1]; out[i * 4 + 2] = P.bone[2]; out[i * 4 + 3] = Math.round(clamp(a[i], 0, 0.85) * 255); }
  const q = await webpFit(() => rawImg(out, N, 4), dst, 90_000, [90, 80, 70, 60]);
  record('iron-dust', { tool: 'procedural (sharp)', file: 'assets/iron/dust.webp', bytes: size(dst), quality: q, cost: 'free' });
  console.log('dust', kb(dst));
}
async function tex() { await steel(); await paper(); await concrete(); await dust(); }

// ---------- fal.ai ----------
const FH = () => ({ Authorization: `Key ${key('FAL_KEY')}`, 'content-type': 'application/json' });
const balance = async () => Number(await (await fetch('https://rest.alpha.fal.ai/billing/user_balance', { headers: FH() })).text());
const IMG = 'blackforestlabs/flux-3/text-to-image';
const VID = 'kling/v4/image-to-video';
async function fal(model, input) {
  const q = await fetchJson(`https://queue.fal.run/${model}`, { method: 'POST', headers: FH(), body: JSON.stringify(input) });
  for (let i = 0; i < 400; i++) {
    await sleep(i < 10 ? 2500 : 5000);
    const s = await fetchJson(q.status_url, { headers: FH() });
    if (s.status === 'COMPLETED') return fetchJson(q.response_url, { headers: FH() });
    if (s.status === 'FAILED' || s.error) throw new Error(`fal ${model} failed`);
  }
  throw new Error(`fal ${model} timed out`);
}
/** this script's own fal.ai spend so far, from the iron- rows of COSTS.md */
function ironSpent() {
  const f = join(ROOT, 'COSTS.md');
  if (!existsSync(f)) return 0;
  return readFileSync(f, 'utf8').split('\n').filter((l) => l.includes('| fal.ai | iron-')).reduce((s, l) => s + (Number(l.split('|')[6]?.trim().replace('$', '')) || 0), 0);
}
/** One paid call: budget, balance and take checks before; the cost is logged after at the measured rate.
 *  (fal.ai posts charges a minute or more late, so the balance difference around one call cannot be trusted.) */
const RATE = { img: 0.048, vidPerSecond: 0.157 }; // measured from the account balance on 2026-12-04
async function paid(id, model, input, cost) {
  if (!canTake(id)) return null;
  const spent = ironSpent();
  if (spent + cost > IRON_BUDGET) { console.log(`stop ${id}: $${spent.toFixed(2)} spent, $${cost} more would pass the $${IRON_BUDGET} budget`); return null; }
  falBudget(cost);
  if (!((await balance()) >= cost)) { console.log(`stop ${id}: the fal.ai balance does not cover $${cost}`); return null; }
  const take = takes(id) + 1;
  record(id, { takes: take, tool: `fal.ai ${model}`, prompt: input.prompt, status: 'pending' });
  const res = await fal(model, input);
  logCost({ service: 'fal.ai', asset: id, model, take, cost });
  return { res, take, cost };
}
const retake = (id) => process.env.RETAKE === id;

// ---------- 2. ink ----------
const INK_STYLE = 'High-speed macro studio photograph. Pure black background, the frame is mostly empty black. Dense white ink in the core thinning to translucent smoky veils and hair-fine wisps at the edges, real fluid turbulence, soft and silky, lit from the side. Abstract, irregular and asymmetrical: not a flower, not a creature, no ring, no disc, no sphere, no bubble, no splash. Monochrome: white ink on black only. No glass, no container, no pipette, no text.';
const INKS = {
  'ink-1': `White ink sinking through still, clear water: a soft vertical plume in the centre of the frame, narrow at the top and billowing wider toward the bottom in layered rolling folds, with thin translucent veils and fine threads trailing off its sides. It stays clear of the left, right and bottom edges. ${INK_STYLE}`,
  'ink-2': `A cloud of white ink spreading sideways through still, clear water: a low, wide, drifting bloom with layered folds and long thin wisps trailing to the right. The ink sits in the centre and never touches the edges of the frame. ${INK_STYLE}`,
  'ink-3': `A soft, roughly round cloud of white ink hanging in still, clear water like a puff of smoke: billowing layered folds, edges dissolving into thin translucent veils and a few fine drifting threads. The cloud sits in the centre and never touches the edges of the frame. ${INK_STYLE}`,
};
const INK_CUT = { 'ink-1': 0.09 };
const INK_FADE_RIGHT = { 'ink-2': 0.5 }; // where the long wisps start to dissolve toward the right edge (0 centre, 1 edge)
/** white-on-black plate to a blood bloom on transparent: luminance becomes alpha, the colour runs --blood-dark to --blood */
async function inkPost(src, dst, cut = 0, fadeRight = 0.8) {
  const S = 768, m = await sharp(src).metadata(), side = Math.round(m.width * (1 - cut));
  // `cut` trims that share off the top (and the same off the sides, centred): it drops the water line on a plume plate
  const g = await sharp(src).extract({ left: Math.round((m.width - side) / 2), top: m.height - side, width: side, height: side }).resize(S, S, { fit: 'cover' }).greyscale().blur(0.6).raw().toBuffer();
  // black floor from the border of the plate
  const edge = []; for (let i = 0; i < S; i += 4) edge.push(g[i], g[(S - 1) * S + i], g[i * S], g[i * S + S - 1]);
  edge.sort((a, b) => a - b); const floor = edge[Math.floor(edge.length * 0.9)] + 5;
  let hi = 0; { const h = new Uint32Array(256); for (const v of g) h[v]++; let acc = 0; for (hi = 255; hi > floor + 20; hi--) { acc += h[hi]; if (acc > S * S * 0.002) break; } }
  // coverage: where the plate is dense the bloom is opaque, even in its own shadows (those go dark red, not see-through)
  const lum = new Float32Array(S * S); for (let i = 0; i < lum.length; i++) lum[i] = clamp((g[i] - floor) / (hi - floor));
  const body = blurWrap(lum, S, 5, 5, 2);
  const stops = [[0, P.bloodDark], [0.55, P.bloodDeep], [1, P.blood]];
  const out = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, l = lum[i];
    const d = Math.max(Math.abs(x / (S - 1) - 0.5), Math.abs(y / (S - 1) - 0.5)) * 2; // 0 centre, 1 edge
    const a = Math.max(Math.pow(l, 0.5), 0.97 * smooth(0.08, 0.3, body[i]) * smooth(0.03, 0.2, l)) * (1 - smooth(0.8, 0.99, d)) * (1 - smooth(fadeRight, 0.97, (x / (S - 1) - 0.5) * 2));
    const c = ramp(stops, Math.pow(l, 1.6));
    out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = Math.round(a * 240);
  }
  return webpFit(() => rawImg(out, S, 4), dst, 90_000, [82, 76, 70, 64, 58, 52, 46, 40]);
}
async function ink() {
  for (const [name, prompt] of Object.entries(INKS)) {
    const id = `iron-${name}`, dst = join(OUT, `${name}.webp`);
    let src = join(RAWD, `${name}-t${takes(id) || 1}.png`);
    if (!existsSync(src) || retake(id)) {
      if (existsSync(dst) && !retake(id)) { console.log(`skip ${name}`); continue; }
      const p = await paid(id, IMG, { prompt, aspect_ratio: '1:1', resolution: '1k', output_format: 'png', safety_tolerance: 2 }, RATE.img);
      if (!p) continue;
      src = await download(p.res.images[0].url, join(RAWD, `${name}-t${p.take}.png`));
      record(id, { status: 'raw', remoteUrl: p.res.images[0].url, cost: p.cost });
    } else if (!need(dst)) { console.log(`skip ${name}`); continue; }
    const q = await inkPost(src, dst, INK_CUT[name] ?? 0, INK_FADE_RIGHT[name] ?? 0.8);
    record(id, { status: 'done', file: `assets/iron/${name}.webp`, bytes: size(dst), quality: q, post: 'greyscale, luminance to alpha, blood ramp #4A0006 to #B3121B (sharp)' });
    console.log(name, kb(dst));
  }
}

/** A long-exposure light leak: a soft red glow along the right edge, on transparent. Procedural. */
async function leak() {
  const dst = join(OUT, 'leak-red.webp');
  if (!need(dst)) return console.log('skip leak-red');
  const W = 540, H = 960, r = rng(4411), out = Buffer.alloc(W * H * 4);
  const wob = Array.from({ length: 5 }, (_, k) => ({ f: k + 1, a: (0.5 + r()) / (k + 1.5), p: r() * 6.283 }));
  const streak = unit(blurWrap(white(1024, rng(88)).subarray(0, 1024 * 8), 1024, 22, 0, 2).subarray(0, 1024)); // faint bands along the film's travel
  const stops = [[0, P.bloodDark], [0.5, P.bloodDeep], [0.86, P.blood], [1, [P.blood[0] * 0.6 + P.cut[0] * 0.4, P.blood[1] * 0.6 + P.cut[1] * 0.4, P.blood[2] * 0.6 + P.cut[2] * 0.4]]];
  for (let y = 0; y < H; y++) {
    const v = y / H; let m = 0; for (const w of wob) m += w.a * Math.sin(w.f * v * 6.283 + w.p);
    const reach = 0.24 + 0.08 * m; // how far the light gets in from the edge on this row
    const lobe = (Math.exp(-(((v - 0.36) / 0.32) ** 2)) * 0.9 + Math.exp(-(((v - 0.88) / 0.17) ** 2)) * 0.4) * (1 + 0.05 * streak[y]);
    for (let x = 0; x < W; x++) {
      const u = 1 - x / W; // distance from the right edge, 0..1
      const I = clamp(lobe * (0.82 * Math.exp(-((u / Math.max(0.06, reach)) ** 1.4)) + 0.18 * Math.exp(-((u / 0.1) ** 2))));
      const c = ramp(stops, Math.pow(I, 1.1)), i = (y * W + x) * 4;
      out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
      out[i + 3] = Math.round(clamp(Math.pow(I, 0.8) * 0.9 * 255 + (r() - 0.5) * 1.6, 0, 255));
    }
  }
  const q = await webpFit(() => rawImg(out, W, 4, H), dst, 90_000, [86, 78, 70, 62]);
  record('iron-leak-red', { tool: 'procedural (sharp)', file: 'assets/iron/leak-red.webp', bytes: size(dst), quality: q, cost: 'free' });
  console.log('leak-red', kb(dst));
}

// ---------- 3. loops ----------
const LOOP_MAX = 1_500_000;
/** Encode one source (any ffmpeg input args) to mp4 + webm under LOOP_MAX each, and a webp poster of frame one. */
async function deliver(name, inArgs, { vf, grain = false } = {}) {
  const mp4 = join(OUT, `${name}.mp4`), webm = join(OUT, `${name}.webm`), poster = join(OUT, `${name}.webp`);
  const filt = vf ? ['-vf', vf] : [];
  // `grain` keeps fine noise through the encoders: it is what stops long dark gradients from banding
  for (const crf of grain ? [15, 17, 19, 21, 23, 25, 27, 29] : [17, 19, 21, 23, 25, 27, 29, 31]) {
    ff(...inArgs, '-an', ...filt, '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-crf', String(crf), '-preset', 'veryslow', ...(grain ? ['-tune', 'grain'] : []), '-movflags', '+faststart', mp4);
    if (size(mp4) <= LOOP_MAX) break;
  }
  for (const crf of grain ? [10, 14, 18, 22, 26, 30, 34, 38] : [22, 25, 28, 31, 34, 37, 40, 43]) {
    ff(...inArgs, '-an', ...filt, '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '0', '-crf', String(crf), '-row-mt', '1', '-deadline', 'good', '-cpu-used', '1', ...(grain ? ['-auto-alt-ref', '0', '-arnr-strength', '0'] : []), webm);
    if (size(webm) <= LOOP_MAX) break;
  }
  if (size(mp4) > LOOP_MAX || size(webm) > LOOP_MAX) throw new Error(`${name} does not fit ${LOOP_MAX} bytes`);
  const png = join(RAWD, `${name}-poster.png`);
  ff('-i', mp4, '-frames:v', '1', png);
  await sharp(png).webp({ quality: 74, effort: 6 }).toFile(poster);
  return { mp4: size(mp4), webm: size(webm), poster: size(poster) };
}
/** Render procedural frames (draw(t 0..1, rgb Float32Array) per frame) to a raw file and deliver it. */
async function procedural(name, W, H, fps, secs, draw, opts) {
  const rawf = join(RAWD, `${name}.rgb`), fd = openSync(rawf, 'w'), frames = Math.round(fps * secs);
  const f = new Float32Array(W * H * 3), b = Buffer.alloc(W * H * 3);
  for (let n = 0; n < frames; n++) {
    f.fill(0); draw(n / frames, f, n);
    for (let i = 0; i < f.length; i++) b[i] = f[i] < 0 ? 0 : f[i] > 255 ? 255 : f[i] + 0.5;
    writeSync(fd, b);
  }
  closeSync(fd);
  const bytes = await deliver(name, ['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-r', String(fps), '-i', rawf], opts);
  rmSync(rawf);
  return { ...bytes, frames, fps, secs, size: `${W}x${H}` };
}

/** Sparse embers rising against black. Every ember lives a whole number of times per loop, so there is no seam. */
async function embers() {
  if (!need(join(OUT, 'loop-embers.mp4'))) return console.log('skip loop-embers');
  const W = 540, H = 960, r = rng(7719);
  const heat = [[0, P.amberDeep], [0.5, P.amber], [1, P.amberCore]];
  const E = Array.from({ length: 30 }, (_, i) => {
    const far = i < 5; // a few out of focus, close to the lens
    return {
      k: r() < 0.2 ? 2 : 1, ph: r(), x0: W * (0.5 + (r() + r() + r() - 1.5) * 0.42), y0: H * (0.78 + r() * 0.3), rise: H * (0.3 + r() * 0.5),
      swayA: 5 + r() * 20, swayF: 0.6 + r() * 1.3, swayP: r() * 6.283, drift: (r() - 0.5) * 70,
      s: far ? 6 + r() * 5 : 1.05 + r() * 0.9, amp: far ? 0.1 + r() * 0.06 : 0.7 + r() * 0.45, far, fl: 1 + Math.floor(r() * 2), flP: r() * 6.283,
    };
  });
  const SUB = 3, shutter = 0.6 / (30 * 6); // three samples across a 0.6-frame shutter: a short trail on the quick ones
  const info = await procedural('loop-embers', W, H, 30, 6, (t, f) => {
    for (const e of E) for (let sub = 0; sub < SUB; sub++) {
      const p = (((t - (sub / SUB) * shutter) * e.k + e.ph) % 1 + 1) % 1;
      const env = smooth(0, 0.1, p) * (1 - smooth(0.5, 0.98, p)) * (1 + 0.16 * Math.sin(6.283 * e.fl * p + e.flP));
      if (env < 0.004) continue;
      const cx = e.x0 + e.swayA * Math.sin(6.283 * e.swayF * p + e.swayP) + e.drift * p, cy = e.y0 - e.rise * (p * (1.25 - 0.25 * p));
      const col = ramp(heat, clamp(1 - p * 1.25)), a = (e.amp * env) / SUB;
      const splat = (s, sy, amp) => {
        const R = Math.ceil(Math.max(s, sy) * 3), X = Math.round(cx), Y = Math.round(cy);
        for (let y = Math.max(0, Y - R); y <= Math.min(H - 1, Y + R); y++) for (let x = Math.max(0, X - R); x <= Math.min(W - 1, X + R); x++) {
          const g = amp * Math.exp(-((x - cx) ** 2) / (2 * s * s) - ((y - cy) ** 2) / (2 * sy * sy)), i = (y * W + x) * 3;
          f[i] += col[0] * g; f[i + 1] += col[1] * g; f[i + 2] += col[2] * g;
        }
      };
      if (e.far) splat(e.s, e.s, a);
      else { splat(e.s, e.s * 1.5, a); splat(e.s * 4.5, e.s * 5.5, a * 0.1); }
    }
    // nothing hotter than --amber-core
    for (let i = 0; i < f.length; i += 3) { if (f[i + 1] > P.amberCore[1]) f[i + 1] = P.amberCore[1]; if (f[i + 2] > P.amberCore[2]) f[i + 2] = P.amberCore[2]; }
  });
  record('iron-loop-embers', { tool: 'procedural (node frames, ffmpeg)', files: ['assets/iron/loop-embers.mp4', 'assets/iron/loop-embers.webm', 'assets/iron/loop-embers.webp'], ...info, cost: 'free' });
  console.log('loop-embers', kb(join(OUT, 'loop-embers.mp4')), kb(join(OUT, 'loop-embers.webm')));
}

/** A red light leak drifting across black: one leak climbs the right edge on the cut's 12 degree lean while a
 *  fainter wash swells and fades in the top-left. Every term is periodic over the loop, so there is no seam. */
async function leakloop() {
  if (!need(join(OUT, 'loop-leak.mp4'))) return console.log('skip loop-leak');
  const W = 540, H = 960, r = rng(5521), tan = Math.tan((12 * Math.PI) / 180), NS = 256;
  const cloud = unit(fbm(NS, 2, 3, rng(613))); // tiling cloud that scrolls exactly one tile per loop
  const stops = [[0, [0, 0, 0]], [0.16, P.bloodDark], [0.55, P.bloodDeep], [0.9, P.blood], [1, [P.blood[0] * 0.7 + P.cut[0] * 0.3, P.blood[1] * 0.7 + P.cut[1] * 0.3, P.blood[2] * 0.7 + P.cut[2] * 0.3]]];
  const lut = Array.from({ length: 1025 }, (_, i) => ramp(stops, i / 1024));
  const info = await procedural('loop-leak', W, H, 24, 6, (t, f) => {
    const ta = (t + 0.45) % 1, tb = (t + 0.95) % 1; // start with the leak mid-frame so the poster is not black
    const ay = (1.3 - 1.6 * ta) * H, aAmp = 0.78 * Math.sin(Math.PI * ta) ** 1.2, aReach = W * (0.3 + 0.07 * Math.sin(6.283 * ta));
    const bAmp = 0.34 * Math.sin(Math.PI * tb) ** 2, bx = W * (-0.05 + 0.3 * tb), by = H * 0.04;
    const scroll = Math.round(t * NS);
    for (let y = 0; y < H; y++) {
      const ny = (((y * NS / H) | 0) + scroll) % NS, env = Math.exp(-(((y - ay) / (H * 0.3)) ** 2)), off = (y - ay) * tan;
      for (let x = 0; x < W; x++) {
        const n = cloud[ny * NS + (((x * NS / H) | 0) % NS)];
        const u = (W - x + off) / aReach; // distance in from the leaning right edge, in reaches
        const A = u < 0 ? 1 : Math.exp(-(u ** 1.5));
        const B = Math.exp(-(((x - bx) / (W * 0.5)) ** 2) - ((y - by) / (H * 0.24)) ** 2);
        let I = (aAmp * env * A + bAmp * B) * (1 + 0.16 * n);
        I = clamp(I + (r() - 0.5) * (0.07 * I + 0.012) * smooth(0, 0.01, I)); // grain in the light only: black stays black, the gradients do not band
        const c = lut[Math.round(I * 1024)], i = (y * W + x) * 3;
        f[i] = c[0]; f[i + 1] = c[1]; f[i + 2] = c[2];
      }
    }
  }, { grain: true });
  record('iron-loop-leak', { tool: 'procedural (node frames, ffmpeg)', files: ['assets/iron/loop-leak.mp4', 'assets/iron/loop-leak.webm', 'assets/iron/loop-leak.webp'], ...info, cost: 'free' });
  console.log('loop-leak', kb(join(OUT, 'loop-leak.mp4')), kb(join(OUT, 'loop-leak.webm')));
}

const LAMP_STILL = 'Cinematic 35mm film still, vertical frame, shot at night, very dark and low-key, deliberately underexposed. A bare cast-concrete sub-basement room. One black enamel industrial pendant lamp hangs on a plain black cord in the upper third of the frame, perfectly centred. It throws a single narrow cone of warm amber tungsten light straight down through faintly hazy air; fine dust motes hang in the cone; a small soft pool of amber light on the bare concrete floor. Everything outside the cone falls away into near-black warm shadow; the far concrete wall is only just visible. Locked-off symmetrical composition, eye level, deep blacks, fine film grain, no lens flare. Only amber light and black shadow, no other colours. Empty room: no people, no furniture, no equipment, no windows, no doors, no text, no signs, no logos.';
const LAMP_MOVE = 'Locked-off static camera on a tripod, no camera movement, no zoom. Fine dust motes drift very slowly through the cone of amber light. The lamp hangs perfectly still. The light stays steady. Nothing else moves. No people appear.';
/** amber gradient map for the lamp loop: soot in the shadows, amber in the pool, nothing past --amber-core */
const LAMP_MAP = "curves=r='0/0.051 0.12/0.09 0.35/0.45 0.62/0.88 0.85/1 1/1':g='0/0.043 0.12/0.068 0.35/0.215 0.62/0.49 0.85/0.67 1/0.83':b='0/0.035 0.12/0.05 0.35/0.09 0.62/0.155 0.85/0.24 1/0.353'";
/** a little local contrast first so the dust motes survive the grade, then the gradient map at `mix` over the original */
const lampGrade = (from, to, mix = 0.78) => `[${from}]unsharp=5:5:1.1:5:5:0,format=gbrp,split[go][gg];[gg]format=gray,format=gbrp,${LAMP_MAP}[gm];[gm][go]blend=all_mode=normal:all_opacity=${mix},format=rgb24,lutrgb=g='min(val,${P.amberCore[1]})':b='min(val,${P.amberCore[2]})',format=yuv420p[${to}]`; // nothing hotter than --amber-core
async function lamp() {
  const id = 'iron-loop-lamp', sid = 'iron-lamp-still';
  if (!need(join(OUT, 'loop-lamp.mp4'))) return console.log('skip loop-lamp');
  // still
  let still = manifest().generated[sid]?.remoteUrl;
  if (!still || retake(sid)) {
    const p = await paid(sid, IMG, { prompt: LAMP_STILL, aspect_ratio: '9:16', resolution: '1k', output_format: 'png', safety_tolerance: 2 }, RATE.img);
    if (!p) return;
    still = p.res.images[0].url;
    await download(still, join(RAWD, `lamp-still-t${p.take}.png`));
    record(sid, { status: 'done', remoteUrl: still, cost: p.cost });
    if (process.env.STILL_ONLY === '1') return console.log('lamp still ready');
  }
  // clip: the last frame is the first frame again, so the motion returns to where it began
  let clip = join(RAWD, `lamp-clip-t${takes(id) || 1}.mp4`);
  if (!existsSync(clip) || retake(id)) {
    const p = await paid(id, VID, { start_image_url: still, end_image_url: still, prompt: LAMP_MOVE, duration: 6, resolution: '720p' }, +(RATE.vidPerSecond * 6).toFixed(3));
    if (!p) return;
    clip = await download(p.res.video.url, join(RAWD, `lamp-clip-t${p.take}.mp4`));
    record(id, { status: 'raw', remoteUrl: p.res.video.url, cost: p.cost, from: sid });
  }
  // loop: start one second in, play to the end, and over the last second dissolve into the first second, so the
  // wrap lands on two consecutive frames of the clip. One blend filter touches every frame, so nothing shifts at the fade.
  const F = Number(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', clip]).toString().trim());
  const XF = 24, NF = F - XF, w = `clip((N-${NF - XF - 1})/${XF + 1},0,1)`;
  const pre = 'fps=24,scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,format=yuv444p';
  const graph = `[0:v]${pre},split[a][b];[a]trim=start_frame=${XF},setpts=PTS-STARTPTS[A];[b]trim=end_frame=${XF},setpts=PTS-STARTPTS,tpad=start=${NF - XF}:start_mode=clone[B];[A][B]blend=all_expr='A*(1-${w})+B*${w}+0.5':shortest=1[l];${lampGrade('l', 'v')}`;
  const inter = join(RAWD, 'lamp-loop.mkv');
  ff('-i', clip, '-filter_complex', graph, '-map', '[v]', '-an', '-c:v', 'libx264', '-crf', '8', '-preset', 'fast', inter);
  const bytes = await deliver('loop-lamp', ['-i', inter], { grain: true });
  record(id, { status: 'done', files: ['assets/iron/loop-lamp.mp4', 'assets/iron/loop-lamp.webm', 'assets/iron/loop-lamp.webp'], ...bytes, secs: +(NF / 24).toFixed(2), post: 'ffmpeg: 1 s tail-into-head dissolve, amber gradient map at 78%' });
  console.log('loop-lamp', kb(join(OUT, 'loop-lamp.mp4')), kb(join(OUT, 'loop-lamp.webm')));
}

// ---------- CREDITS.md: one section, rewritten in place ----------
function credits() {
  const m = manifest().generated, c = m['iron-concrete-fine'] ?? {};
  const body = [
    '<!-- iron:start -->',
    '## Iron Room surface kit (`public/assets/iron/`)',
    '',
    'Made by `tools/gen-iron-assets.mjs`. Nothing here carries text, a logo or a likeness.',
    '',
    `- \`concrete-fine.webp\`: from [${c.name ?? 'Hangar Concrete Floor'}](${c.source ?? `https://polyhaven.com/a/${CONCRETE}`}) by ${(c.authors ?? []).join(', ') || 'Poly Haven'}, Poly Haven, CC0 1.0 (public domain); flattened and graded to the plate colour.`,
    '- `steel-brushed.webp`, `paper-bone.webp`, `dust.webp`, `leak-red.webp`, `loop-embers.*`, `loop-leak.*`: original, procedural (seeded noise drawn with sharp and ffmpeg). No third-party source.',
    `- \`ink-1.webp\`, \`ink-2.webp\`, \`ink-3.webp\`: original plates generated with fal.ai (\`${IMG}\`), white ink in water on black, converted to alpha and graded to the blood palette.`,
    `- \`loop-lamp.*\`: original still generated with fal.ai (\`${IMG}\`), animated with fal.ai (\`${VID}\`), looped and graded with ffmpeg. An empty room: no people.`,
    '<!-- iron:end -->',
  ].join('\n');
  const path = join(ROOT, 'CREDITS.md'), prev = existsSync(path) ? readFileSync(path, 'utf8') : '# Credits\n';
  const next = prev.includes('<!-- iron:start -->') ? prev.replace(/<!-- iron:start -->[\s\S]*<!-- iron:end -->/, body) : `${prev.replace(/\n*$/, '\n')}\n${body}\n`;
  if (next !== prev) writeFileSync(path, next);
  console.log('CREDITS.md iron section ok');
}

const JOBS = { tex, steel, paper, concrete, dust, ink, leak, embers, leakloop, lamp, credits };
const want = process.argv.slice(2);
for (const j of want[0] === 'all' ? ['tex', 'ink', 'leak', 'embers', 'leakloop', 'lamp', 'credits'] : want) {
  if (!JOBS[j]) { console.error(`unknown job ${j}`); continue; }
  try { await JOBS[j](); } catch (e) { console.error(`FAIL ${j}: ${e.message}`); process.exitCode = 1; }
}
