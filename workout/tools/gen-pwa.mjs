// The PWA launch set: node tools/gen-pwa.mjs [--only=icons|splash]  (idempotent)
//   public/icons/*  app icon (any, maskable, apple-touch, favicon, svg), drawn from the wordmark: the mark is
//                   rendered once, large, in Chromium (the only renderer here that loads the self-hosted Bodoni Moda /
//                   Instrument Sans woff2), trimmed, then scaled by sharp onto a dithered soot + amber pool
//   public/splash/* iPhone launch screens (portrait): the launch picture index.html paints first (tools/gen-boot.mjs,
//                   between the boot markers), drawn by Chromium at each iPhone's size, pixel ratio and status bar
// Run it with --only=splash after tools/gen-boot.mjs has changed the launch picture.
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const FONTS = `${ROOT}/node_modules/@fontsource-variable`;
const BODONI = `${FONTS}/bodoni-moda/files/bodoni-moda-latin-opsz-normal.woff2`;
const INSTR = `${FONTS}/instrument-sans/files/instrument-sans-latin-wght-normal.woff2`;
const INTERT = `${FONTS}/inter-tight/files/inter-tight-latin-wght-normal.woff2`;
const OUT_I = `${ROOT}/public/icons`, OUT_S = `${ROOT}/public/splash`;
mkdirSync(OUT_I, { recursive: true }); mkdirSync(OUT_S, { recursive: true });
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
if (ONLY && ONLY !== 'icons' && ONLY !== 'splash') throw new Error(`--only takes icons or splash, not ${ONLY}`);

const SOOT = [0x0d, 0x0b, 0x09], AMBER = [0xff, 0x9a, 0x2e];
const BONE = '#EEE9DE', CUT = '#FF2A2F', CONCRETE = '#B5AEA2';

if (ONLY !== 'splash') {
// ---------- 1. glyph layers (transparent, trimmed) ----------
const fontCss = `
@font-face{font-family:'BM';src:url('file://${BODONI}') format('woff2');font-weight:400 900}
@font-face{font-family:'IS';src:url('file://${INSTR}') format('woff2');font-weight:400 700}
@font-face{font-family:'IT';src:url('file://${INTERT}') format('woff2');font-weight:100 900}
body{margin:0;background:transparent}
.m{position:absolute;left:100px;top:100px;display:inline-flex;align-items:baseline;white-space:nowrap;line-height:1;font-size:var(--fs)}
.d{font-family:'BM';font-weight:600;letter-spacing:-0.01em;color:${BONE};font-variation-settings:'opsz' 28;font-variant-numeric:lining-nums;display:inline-block}
/* the icon is read at 60 px: the lowest optical size keeps the hairlines of the N standing */
.d.i{font-variation-settings:'opsz' 6;font-weight:700}
.cut{position:relative;display:inline-block;height:0.98em;width:0.3em;margin:0 0.07em;vertical-align:-0.15em}
.cut i{position:absolute;left:calc(50% - 0.045em);top:0;height:100%;width:0.09em;transform:rotate(12deg);background:${CUT}}
.s{font-family:'IS';font-weight:500;font-size:0.79em;letter-spacing:-0.005em;color:${CONCRETE};margin-left:0.42em}`;
const TMP = mkdtempSync(`${tmpdir()}/gen-pwa-`);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 4000, height: 1000 }, deviceScaleFactor: 1 });
async function layer(html) {
  const f = `${TMP}/layer.html`; // a file:// page, so the woff2 files can load
  writeFileSync(f, `<!doctype html><meta charset="utf-8"><style>${fontCss}</style>${html}`);
  await page.goto(`file://${f}`);
  await page.evaluate(async () => { await document.fonts.load("600 100px BM"); await document.fonts.load("500 100px IS"); await document.fonts.load("900 100px IT"); });
  const png = await page.screenshot({ omitBackground: true });
  return sharp(png).trim({ threshold: 1 }).png().toBuffer({ resolveWithObject: true });
}
// The N/G12 slash monogram (chosen Dec 2026): N and G in Inter Tight Black, locked by one amber slash, 12 under them.
// Drawn on the same 100-unit grid as the mockup the owner picked, at 10x, then trimmed.
const MARK = await layer(`<svg class="m" width="1000" height="1000" viewBox="0 0 100 100" style="overflow:visible">
  <text x="19" y="62" style="font-family:IT;font-weight:900;font-size:42px;letter-spacing:-2px" fill="${BONE}">N</text>
  <text x="54" y="62" style="font-family:IT;font-weight:900;font-size:42px;letter-spacing:-2px" fill="${BONE}">G</text>
  <path d="M44 70 L58 26" stroke="#FF9A2E" stroke-width="6" stroke-linecap="round"/>
  <text x="50" y="84" text-anchor="middle" style="font-family:IT;font-weight:800;font-size:13px;letter-spacing:2px" fill="#9C958A">12</text></svg>`);
const WORD = await layer(`<div class="m" style="--fs:400px"><span class="d">N<span class="cut"><i></i></span>G12</span><span class="s">Iron Room</span></div>`);
await browser.close();

// ---------- 2. background: soot + amber pool, dithered ----------
function bgRaw(w, h, { peak = 0.2, reach = 0.95, cx = 0.5, cy = -0.04 } = {}) {
  const buf = Buffer.alloc(w * h * 3);
  const R = reach * w; // pool radius (in px), a little wider than tall: ellipse 1 : 0.9
  // 8x8 Bayer matrix: an ordered dither is as invisible as noise but compresses to almost nothing
  const bayer = (() => { let m = [[0]]; for (let n = 1; n < 8; n *= 2) { const k = m.length; const g = Array.from({ length: k * 2 }, () => Array(k * 2)); for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) { const v = m[y][x] * 4; g[y][x] = v; g[y][x + k] = v + 2; g[y + k][x] = v + 3; g[y + k][x + k] = v + 1; } m = g; } return m; })();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5 - cx * w) / R, dy = (y + 0.5 - cy * h) / (R * 0.9);
    const d = Math.sqrt(dx * dx + dy * dy);
    const t = Math.max(0, 1 - d);
    const a = peak * t * t * (3 - 2 * t) * t; // soft shoulder, long toe: no visible rim
    const o = (y * w + x) * 3;
    for (let c = 0; c < 3; c++) {
      const v = SOOT[c] + (AMBER[c] - SOOT[c]) * a + (bayer[y & 7][x & 7] + 0.5) / 64 - 0.5; // ordered dither
      buf[o + c] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return buf;
}
const bg = (w, h, o) => sharp(bgRaw(w, h, o), { raw: { width: w, height: h, channels: 3 } });
const scaled = (buf, w, h) => sharp(buf).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();

// ---------- 3. icons ----------
const mk = MARK.info; // trimmed mark size (aspect)
async function iconPng(S, { span, round = false, flat = false }) {
  // span: mark's half-diagonal as a fraction of S (maskable) or width fraction (normal)
  const mw = Math.round(span * S), mh = Math.round(mw * mk.height / mk.width);
  const mark = await scaled(MARK.data, mw, mh);
  const base = await bg(S, S, { peak: 0.22, reach: 1.0 }).png().toBuffer();
  let img = sharp(base).composite([{ input: mark, left: Math.round((S - mw) / 2), top: Math.round((S - mh) / 2) }]);
  if (round) {
    const r = Math.round(S * 0.2237);
    img = sharp(await img.png().toBuffer()).composite([{ input: Buffer.from(`<svg width="${S}" height="${S}"><rect width="${S}" height="${S}" rx="${r}"/></svg>`), blend: 'dest-in' }]);
  }
  return flat ? img.flatten({ background: '#0D0B09' }).png({ compressionLevel: 9 }) : img.png({ compressionLevel: 9 });
}
const WIDTH_ANY = 0.56;
// maskable: the whole mark (its half-diagonal) inside the central 80% circle, with air
const hd = Math.hypot(mk.width, mk.height) / 2 / mk.width; // half-diagonal per unit width
const WIDTH_MASK = Math.min(0.5, 0.36 / hd);
await (await iconPng(512, { span: WIDTH_ANY, round: true })).toFile(`${OUT_I}/icon-512.png`);
await (await iconPng(192, { span: WIDTH_ANY, round: true })).toFile(`${OUT_I}/icon-192.png`);
await (await iconPng(512, { span: WIDTH_MASK, flat: true })).toFile(`${OUT_I}/icon-maskable-512.png`);
await (await iconPng(180, { span: WIDTH_ANY, flat: true })).toFile(`${OUT_I}/apple-touch-icon.png`);
await (await iconPng(32, { span: 0.78, round: true })).toFile(`${OUT_I}/favicon-32.png`);

// icon.svg: all vector (tile, lamp pool, the cut); the letters are live text and fall back to a serif off-network
const ang = (12 * Math.PI) / 180;
writeFileSync(`${OUT_I}/icon.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
<defs><radialGradient id="p" cx="50%" cy="-4%" r="100%"><stop offset="0" stop-color="#FF9A2E" stop-opacity=".24"/><stop offset=".45" stop-color="#FF9A2E" stop-opacity=".08"/><stop offset="1" stop-color="#FF9A2E" stop-opacity="0"/></radialGradient></defs>
<rect width="512" height="512" rx="114" fill="#0D0B09"/><rect width="512" height="512" rx="114" fill="url(#p)"/>
<g transform="translate(26 26) scale(4.6)" font-family="'Inter Tight','SF Pro Display',system-ui,sans-serif">
<text x="19" y="62" font-weight="900" font-size="42" letter-spacing="-2" fill="#EEE9DE">N</text><text x="54" y="62" font-weight="900" font-size="42" letter-spacing="-2" fill="#EEE9DE">G</text>
<path d="M44 70 L58 26" stroke="#FF9A2E" stroke-width="6" stroke-linecap="round"/>
<text x="50" y="84" text-anchor="middle" font-weight="800" font-size="13" letter-spacing="2" fill="#9C958A">12</text></g>
</svg>
`);
}

// ---------- 4. splash screens ----------
// The launch screen is the app's own first paint: the launch picture tools/gen-boot.mjs writes into index.html (soot,
// the dark wall, the pendant hanging from the top edge, the name on the 40% line), drawn by its own markup at each
// iPhone's size and pixel ratio. The pendant hangs from under the status bar, so each is drawn with that iPhone's
// top inset (portrait, standalone). iOS shows this, the page paints the same picture, and nothing moves.
//   [width, height, pixel ratio, top inset] in CSS px
const SPLASH = [
  [440, 956, 3, 62], [430, 932, 3, 59], [420, 912, 3, 62], [402, 874, 3, 62], [393, 852, 3, 59], [390, 844, 3, 47],
  [428, 926, 3, 47], [375, 812, 3, 44], [414, 896, 3, 44], [414, 896, 2, 48], [375, 667, 2, 20],
];
if (ONLY !== 'icons') {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const block = /<!-- boot:start[\s\S]*?boot:end -->/.exec(html)?.[0];
  const head = /<style>([\s\S]*?)<\/style>/.exec(html.slice(0, html.indexOf('</head>')))?.[1] ?? '';
  if (!block || !block.includes('boot-wall')) throw new Error('index.html has no launch picture yet: run tools/gen-boot.mjs first');
  const browser = await chromium.launch();
  for (const [cw, ch, dpr, top] of SPLASH) {
    const page = await browser.newPage({ viewport: { width: cw, height: ch }, deviceScaleFactor: dpr });
    // the status bar's inset is the iPhone's, not this browser's
    const doc = `<!doctype html><html><head><meta charset="utf-8"><style>${head}</style></head><body style="margin:0"><div id="root">${block.replaceAll('env(safe-area-inset-top,0px)', `${top}px`)}</div></body></html>`;
    await page.setContent(doc, { waitUntil: 'load' });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const png = await page.screenshot();
    await page.close();
    const [w, h] = [cw * dpr, ch * dpr];
    const meta = await sharp(png).metadata();
    if (meta.width !== w || meta.height !== h) throw new Error(`splash ${w}x${h} came out ${meta.width}x${meta.height}`);
    // a dark room of few colours: a palette keeps each file small
    await sharp(png).removeAlpha().png({ palette: true, quality: 100, colours: 256, dither: 0, effort: 10, compressionLevel: 9 }).toFile(`${OUT_S}/splash-${w}x${h}.png`);
  }
  await browser.close();
}
console.log(`pwa ${ONLY ?? 'icons + splash'} written`);
