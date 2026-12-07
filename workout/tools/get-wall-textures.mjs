// The two wall materials the ambient shader lights (src/ambient): cast concrete and the brick return wall.
// Poly Haven (CC0), 1k, re-toned into the palette (DESIGN.md section 1) and written as WebP under 160 KB each.
//   node tools/get-wall-textures.mjs            -> public/assets/iron/wall-{concrete,brick}-{albedo,normal}.webp
//   RAW_DIR=/some/dir node tools/get-wall-textures.mjs   keeps the downloaded originals there (default tools/.raw/ph)
// Idempotent: originals are downloaded once; the four outputs are always re-written from them.
//
// The albedos carry no colour of their own. Each pixel keeps the photo's luminance and takes its hue from
// palette tokens: concrete is --concrete; brick is --brick shading to --rust on the paler faces, with --concrete
// mortar. Light and shadow are the shader's job, so the maps sit near mid-tone to keep their 8 bits of detail.
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'assets', 'iron');
const RAW = process.env.RAW_DIR ?? join(ROOT, 'tools', '.raw', 'ph');
const PH = join(ROOT, 'public', 'assets', 'ph');
const UA = { 'User-Agent': 'iron-room-build/1.0' };
const LIMIT = 160 * 1024;
mkdirSync(OUT, { recursive: true });
mkdirSync(RAW, { recursive: true });

// palette (DESIGN.md section 1), 0..1 sRGB
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const CONCRETE = hex('#B5AEA2'), BRICK = hex('#7A3B2A'), RUST = hex('#9C4A22');
const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
/** a token scaled to luminance 1, so `hue * y` has luminance y */
const hue = (c) => c.map((v) => v / luma(c));
const H_CONCRETE = hue(CONCRETE);
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

async function polyhaven(id, map) {
  const dst = join(RAW, `${id}_${map}_1k.jpg`);
  if (existsSync(dst)) return dst;
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers: UA })).json();
  const url = files[map]?.['1k']?.jpg?.url;
  if (!url) throw new Error(`no 1k ${map} for ${id}`);
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${id} ${map}`);
  writeFileSync(dst, Buffer.from(await r.arrayBuffer()));
  return dst;
}

/** Re-tone an albedo pixel by pixel. `tone(r, g, b, y)` returns palette-mixed rgb in 0..1. */
async function albedo(src, dst, size, tone) {
  const { data, info } = await sharp(src).resize(size, size, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(info.width * info.height * 3);
  for (let i = 0; i < data.length; i += 3) {
    const r = data[i] / 255, g = data[i + 1] / 255, b = data[i + 2] / 255;
    const c = tone(r, g, b, luma([r, g, b]));
    for (let k = 0; k < 3; k++) out[i + k] = Math.round(255 * Math.min(1, Math.max(0, c[k])));
  }
  return fit((q) => sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality: q, effort: 6, smartSubsample: true }), dst, 82);
}

/** A normal map: resize and renormalise (resizing shortens the vectors), keep the chroma sharp. */
async function normal(src, dst, size) {
  const { data, info } = await sharp(src).resize(size, size, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 3) {
    const x = data[i] / 127.5 - 1, y = data[i + 1] / 127.5 - 1, z = Math.max(0.05, data[i + 2] / 127.5 - 1);
    const l = Math.hypot(x, y, z) || 1;
    data[i] = Math.round((x / l + 1) * 127.5); data[i + 1] = Math.round((y / l + 1) * 127.5); data[i + 2] = Math.round((z / l + 1) * 127.5);
  }
  return fit((q) => sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality: q, effort: 6, smartSubsample: true }), dst, 84);
}

/** Write at the highest quality that stays under the limit. */
async function fit(make, dst, q0) {
  for (let q = q0; q >= 40; q -= 4) {
    const buf = await make(q).toBuffer();
    if (buf.length <= LIMIT) { writeFileSync(dst, buf); return `${dst.split('/').pop()}  q${q}  ${(buf.length / 1024).toFixed(0)} KB`; }
  }
  throw new Error(`${dst} does not fit in ${LIMIT} bytes`);
}

// concrete: Poly Haven "Concrete" (cast panels, formwork seams, bug holes)
const cDiff = await polyhaven('concrete', 'Diffuse');
const cNor = await polyhaven('concrete', 'nor_gl');
// brick: Poly Haven "Red Brick 03", already in the repo at 1k
const bDiff = join(PH, 'red_brick_03_diffuse_1k.webp');
const bNor = join(PH, 'red_brick_03_nor_gl_1k.webp');

const log = [];
// concrete: one hue; a little more contrast than the photo so the pour marks read under a dim lamp
log.push(await albedo(cDiff, join(OUT, 'wall-concrete-albedo.webp'), 1024, (_r, _g, _b, y) => {
  const v = 0.5 + (y - 0.36) * 1.25;
  return H_CONCRETE.map((h) => h * v * 0.62);
}));
log.push(await normal(cNor, join(OUT, 'wall-concrete-normal.webp'), 1024));
// brick: how red a pixel is separates face from mortar; paler faces lean to rust. Faces sit at the --brick token
// itself (a face of average brightness is exactly #7A3B2A), mortar at about 60% --concrete.
log.push(await albedo(bDiff, join(OUT, 'wall-brick-albedo.webp'), 1024, (r, _g, b, y) => {
  const face = sstep(0.16, 0.42, (r - b) / Math.max(r, 0.02));
  const brick = mix(BRICK, RUST, 0.55 * sstep(0.26, 0.42, y)).map((c) => c * Math.min(1.5, 0.34 + y * 2.4));
  const mortar = CONCRETE.map((c) => c * (0.16 + y * 0.92));
  return mix(mortar, brick, face);
}));
log.push(await normal(bNor, join(OUT, 'wall-brick-normal.webp'), 1024));

for (const l of log) console.log(l);
for (const f of ['wall-concrete-albedo', 'wall-concrete-normal', 'wall-brick-albedo', 'wall-brick-normal']) {
  if (statSync(join(OUT, `${f}.webp`)).size > LIMIT) throw new Error(`${f} is over the limit`);
}
console.log('Poly Haven (CC0): Concrete, Red Brick 03. Credit them in CREDITS.md.');
