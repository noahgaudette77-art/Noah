// Contact sheet of a capture folder (tops of each screen). Usage: node polish/sheet.mjs <dir> <prefix> <out.png>
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
const sharp = createRequire(import.meta.url)('sharp');
const [D, P, O] = process.argv.slice(2);
const fs = readdirSync(D).filter((f) => f.startsWith(P) && f.endsWith('.png')).sort();
const W = 240, H = 520;
const ims = await Promise.all(fs.map((f) => sharp(`${D}/${f}`).resize({ width: W }).extract({ left: 0, top: 0, width: W, height: H }).toBuffer().catch(() => sharp(`${D}/${f}`).resize({ width: W, height: H, fit: 'cover', position: 'top' }).toBuffer())));
const cols = 6, rows = Math.ceil(ims.length / cols);
await sharp({ create: { width: cols * (W + 6), height: rows * (H + 6), channels: 3, background: '#222' } }).composite(ims.map((b, i) => ({ input: b, left: (i % cols) * (W + 6), top: Math.floor(i / cols) * (H + 6) }))).png().toFile(O);
console.log(fs.join(' '));
