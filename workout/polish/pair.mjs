// Stacks before (top) and after (bottom) contact sheets: node polish/pair.mjs <name> <out.png>
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');
const [n, out] = process.argv.slice(2);
const a = await sharp(`polish/r2/before/${n}.png`).metadata(), b = await sharp(`polish/r2/after/${n}.png`).metadata();
const W = Math.max(a.width, b.width);
const lab = (t) => Buffer.from(`<svg width="${W}" height="26"><rect width="${W}" height="26" fill="#222"/><text x="10" y="19" font-family="sans-serif" font-size="16" font-weight="bold" fill="white">${t}</text></svg>`);
await sharp({ create: { width: W, height: a.height + b.height + 52, channels: 3, background: '#000' } })
  .composite([{ input: lab('BEFORE (round 1)'), left: 0, top: 0 }, { input: `polish/r2/before/${n}.png`, left: 0, top: 26 }, { input: lab('AFTER (round 2)'), left: 0, top: 26 + a.height }, { input: `polish/r2/after/${n}.png`, left: 0, top: 52 + a.height }])
  .png().toFile(out);
