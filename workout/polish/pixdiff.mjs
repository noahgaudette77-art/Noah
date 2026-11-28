// Pixel-diffs two capture folders. Usage: node polish/pixdiff.mjs <a> <b> [diffOut]
// A pixel counts as changed when any channel differs by more than TOL (default 8 of 255).
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');
const [A, B, OUT] = process.argv.slice(2);
const TOL = Number(process.env.TOL ?? 8);
if (OUT) mkdirSync(OUT, { recursive: true });
const rows = [];
for (const f of readdirSync(A).filter((x) => x.endsWith('.png')).sort()) {
  let b;
  try { b = await sharp(`${B}/${f}`).raw().ensureAlpha().toBuffer({ resolveWithObject: true }); } catch { rows.push({ f, note: 'missing in B' }); continue; }
  const a = await sharp(`${A}/${f}`).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) { rows.push({ f, note: `size ${a.info.width}x${a.info.height} -> ${b.info.width}x${b.info.height}` }); continue; }
  const n = a.info.width * a.info.height; let changed = 0; let minY = Infinity, maxY = -1;
  const mask = OUT ? Buffer.alloc(n * 4) : null;
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const d = Math.max(Math.abs(a.data[o] - b.data[o]), Math.abs(a.data[o + 1] - b.data[o + 1]), Math.abs(a.data[o + 2] - b.data[o + 2]));
    if (d > TOL) { changed++; const y = Math.floor(i / a.info.width); if (y < minY) minY = y; if (y > maxY) maxY = y; if (mask) { mask[o] = 255; mask[o + 3] = 255; } }
    else if (mask) { const g = (a.data[o] + a.data[o + 1] + a.data[o + 2]) / 9; mask[o] = mask[o + 1] = mask[o + 2] = g; mask[o + 3] = 255; }
  }
  const pct = (100 * changed) / n;
  rows.push({ f, pct: +pct.toFixed(3), rows: changed ? `${minY}-${maxY}` : '' });
  if (OUT && changed) await sharp(mask, { raw: { width: a.info.width, height: a.info.height, channels: 4 } }).resize({ width: 390 }).png().toFile(`${OUT}/${f}`);
}
for (const r of rows) console.log(r.note ? `${r.f}  ${r.note}` : `${r.f}  ${r.pct}%  ${r.rows}`);
writeFileSync(`${OUT ?? '.'}/pixdiff.json`, JSON.stringify(rows, null, 1));
