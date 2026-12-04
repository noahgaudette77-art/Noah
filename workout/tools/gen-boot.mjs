// The launch mark: what index.html shows before any script has run.
// It is the Cold Open's own small wordmark, photographed from the built app at 3x and inlined into index.html as an
// image, in the same place the app then draws it. The first paint is the brand, on soot, with no font to wait for.
//   npm run build && node tools/gen-boot.mjs [--dist=<folder with a production build>]     then build again
// Re-run when the wordmark in src/coldopen changes (.co-mark). It rewrites the block between the boot markers.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { chromium, preview } from '../scripts/lib/serve.mjs';

const DIST = process.argv.find((a) => a.startsWith('--dist='))?.slice(7);
const HTML = new URL('../index.html', import.meta.url).pathname;
const PAD = 24; // clear space around the mark, in CSS px
const W = 390, H = 844; // even numbers: the mark's centre lands on a whole pixel

const srv = await preview(Number(process.env.PORT ?? 4663), DIST);
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
await p.goto(srv.url); // a first visit: the gate
await p.waitForSelector('.co .co-mark', { timeout: 20000 });
await p.evaluate(async () => { await document.fonts.ready; await Promise.all([document.fonts.load('600 21px "Bodoni Moda Variable"'), document.fonts.load('500 17px "Instrument Sans Variable"')]); });
const box = await p.evaluate(() => {
  // the mark alone, where it stands, on nothing
  const mark = document.querySelector('.co .co-mark');
  const stage = document.createElement('div');
  stage.id = 'boot-shot'; stage.className = 'co'; stage.style.cssText = 'background:none;animation:none';
  const mid = document.createElement('div'); mid.className = 'co-mid';
  mid.appendChild(mark.cloneNode(true)); stage.appendChild(mid); document.body.appendChild(stage);
  const style = document.createElement('style');
  style.textContent = 'html, body { background: transparent !important; } body > :not(#boot-shot) { display: none !important; } #boot-shot * { animation: none !important; opacity: 1 !important; }';
  document.head.appendChild(style);
  const r = stage.querySelector('.co-mark').getBoundingClientRect();
  return { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height, text: stage.innerText.trim() };
});
if (Math.abs(box.cx - W / 2) > 0.01 || Math.abs(box.cy - H / 2) > 0.01) throw new Error(`the mark is not centred on the screen (${box.cx}, ${box.cy}); the launch mark assumes it is`);
const hw = Math.ceil(box.w / 2) + PAD, hh = Math.ceil(box.h / 2) + PAD;
const png = await p.screenshot({ omitBackground: true, clip: { x: W / 2 - hw, y: H / 2 - hh, width: 2 * hw, height: 2 * hh } });
await b.close(); srv.stop();

const webp = await sharp(png).webp({ lossless: true, effort: 6 }).toBuffer();
const { channels } = await sharp(png).stats();
if (channels[3].max === 0) throw new Error('the capture is empty');
const block = `<!-- boot:start (tools/gen-boot.mjs) --><div class="boot"><img alt="N/G12 Iron Room" width="${2 * hw}" height="${2 * hh}" decoding="sync" src="data:image/webp;base64,${webp.toString('base64')}" /></div><!-- boot:end -->`;
const html = readFileSync(HTML, 'utf8');
const next = /<!-- boot:start[\s\S]*?boot:end -->/.test(html)
  ? html.replace(/<!-- boot:start[\s\S]*?boot:end -->/, block)
  : html.replace('<div id="root"></div>', `<div id="root">${block}</div>`);
if (next === html && !html.includes(block)) throw new Error('index.html has no place for the launch mark');
writeFileSync(HTML, next);
console.log(`launch mark: ${2 * hw} x ${2 * hh} px, ${(webp.length / 1024).toFixed(1)} KB, "${box.text.replace(/\s+/g, ' ')}"`);
process.exit(0);
