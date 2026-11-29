// Same procedural recipe as tools/gen-textures.mjs, drawn at 2x so the textures stay sharp on a 3x iPhone screen:
// aged cream paper (History log, posters, prints) at 2048 px and the paint/stamp edge mask at 1024 px. CSS sizes are
// unchanged, so the pattern and look are the same, only crisper. The film grain and the crease overlay are left
// alone: the demo-video frame uses them. Usage: node tools/gen-textures-hd.mjs
import { join } from 'node:path';
import sharp from 'sharp';
import { ASSETS, ensureDir, record } from './lib.mjs';

const out = ensureDir(join(ASSETS, 'tex'));
let seed = 1974;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// tileable value noise
function noise(size, cells) {
  const g = Array.from({ length: cells * cells }, rnd);
  const at = (x, y) => g[((y % cells) + cells) % cells * cells + (((x % cells) + cells) % cells)];
  const f = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const gx = (x / size) * cells, gy = (y / size) * cells;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    f[y * size + x] = a + (b - a) * sy;
  }
  return f;
}

async function paper(K = 2) {
  const S = 1024 * K;
  // the same three noise scales (cells per tile), so the mottling has the same size on screen
  const n1 = noise(S, 6), n2 = noise(S, 24), n3 = noise(S, 96);
  const px = Buffer.alloc(S * S * 3);
  const base = [237, 227, 204];
  const v = new Float32Array(S * S);
  for (let i = 0; i < S * S; i++) v[i] = (n1[i] - 0.5) * 14 + (n2[i] - 0.5) * 7 + (n3[i] - 0.5) * 5 + (rnd() - 0.5) * 6;
  // fibres: short faint strokes, scaled with the tile (same count per tile, same on-screen length)
  for (let k = 0; k < 2600; k++) {
    const x = rnd() * S, y = rnd() * S; const a = rnd() * Math.PI, len = (6 + rnd() * 22) * K, d = (rnd() < 0.6 ? -1 : 1) * (3 + rnd() * 5);
    for (let t = 0; t < len; t++) { const xi = Math.floor(x + Math.cos(a) * t) & (S - 1), yi = Math.floor(y + Math.sin(a) * t) & (S - 1); v[yi * S + xi] += d; }
  }
  // foxing: a few warm brown spots
  const fox = [];
  for (let k = 0; k < 22; k++) fox.push([rnd() * S, rnd() * S, (3 + rnd() * 14) * K, 0.2 + rnd() * 0.6]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    let r = base[0] + v[i], g = base[1] + v[i], b = base[2] + v[i] * 1.1;
    for (const [fx, fy, fr, fa] of fox) {
      const dx = Math.min(Math.abs(x - fx), S - Math.abs(x - fx)), dy = Math.min(Math.abs(y - fy), S - Math.abs(y - fy));
      const d = Math.sqrt(dx * dx + dy * dy) / fr;
      if (d < 1.6) { const w = fa * Math.max(0, 1 - d / 1.6) ** 1.5; r -= 28 * w; g -= 40 * w; b -= 62 * w; }
    }
    px[i * 3] = Math.max(0, Math.min(255, r)); px[i * 3 + 1] = Math.max(0, Math.min(255, g)); px[i * 3 + 2] = Math.max(0, Math.min(255, b));
  }
  const r = await sharp(px, { raw: { width: S, height: S, channels: 3 } }).webp({ quality: 74 }).toFile(join(out, 'paper-cream.webp'));
  console.log(`paper-cream.webp ${S}px ${(r.size / 1024).toFixed(0)} KB`);
}

async function paintMask(K = 2) {
  // mostly opaque with worn specks and dry-brush streaks: eats into stencil paint and stamp ink
  const S = 512 * K, n = noise(S, 40), n2 = noise(S, 160), px = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const streak = Math.sin((x / K + n[i] * 60) * 0.21) * 0.5 + 0.5;
    const v = n2[i] * 0.7 + n[i] * 0.3;
    const a = v < 0.2 ? 0 : v < 0.25 ? 120 : streak < 0.025 ? 120 : 255;
    px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = 255; px[i * 4 + 3] = a;
  }
  const r = await sharp(px, { raw: { width: S, height: S, channels: 4 } }).png({ compressionLevel: 9 }).toFile(join(out, 'paint-mask.png'));
  console.log(`paint-mask.png ${S}px ${(r.size / 1024).toFixed(0)} KB`);
}

await paper();
await paintMask();
record('tex-procedural-hd', { tool: 'procedural (tools/gen-textures-hd.mjs, 2x)', files: ['assets/tex/paper-cream.webp', 'assets/tex/paint-mask.png'], cost: 'free' });
