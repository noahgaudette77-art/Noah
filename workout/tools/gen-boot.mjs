// The launch picture: what index.html shows before any script has run.
// It is the Cold Open's first frame, the gate's and the short open's alike: soot, the wall barely there, the pendant
// hanging dark from the top edge and the name lockup (N/G12 over Iron Room) on the 40% line. It is drawn from the
// built app's gate and written into index.html between the boot markers, with its own CSS (the app's stylesheet
// only arrives after it):
//   the lockup   photographed at 3x from the gate ([data-co-name] and the line under it), alone, on nothing
//   the pendant  the gate's own drawing (its dark parts), as markup
//   the wall     the gate's dark wall: the wall texture, small (it is shown at 6%), inlined
// When React first renders, the Cold Open takes the picture over until the gate has painted (src/coldopen/boot.ts),
// and the gate's dark wall wears this very image, so the two are one picture. The new picture is then checked
// against the gate at three phone sizes, and the run fails if they differ.
//   npm run build && node tools/gen-boot.mjs [--dist=<folder with a production build>]     then build again
// Re-run when the gate's lockup, pendant or dark wall change (src/coldopen). tools/gen-pwa.mjs --only=splash then
// draws the iOS launch screens from the same block.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { chromium, preview } from '../scripts/lib/serve.mjs';

const DIST = process.argv.find((a) => a.startsWith('--dist='))?.slice(7);
const HTML = new URL('../index.html', import.meta.url).pathname;
const TEXTURE = new URL('../public/assets/iron/wall-concrete-albedo.webp', import.meta.url).pathname;
const PAD = 24; // clear space around the lockup, in CSS px
const W = 390, H = 844; // the lockup is photographed here (even width: it is centred on a whole pixel)
// the phones it is checked on: the three QA sizes at 3x, and 2x and an odd width (its middle falls between pixels)
const CHECK = [[390, 844, 3], [360, 740, 3], [430, 932, 3], [375, 812, 3], [390, 844, 2], [375, 667, 2], [414, 896, 2]];
const MARKS = /<!-- boot:start[\s\S]*?boot:end -->/;
const SEEN = `${tmpdir()}/gen-boot-check`;
const WORKERS = ['https://temp-mw.noahgaudette77.workers.dev/**', 'https://tempo-backup.noahgaudette77.workers.dev/**'];

const srv = await preview(Number(process.env.PORT ?? 4663), DIST);
const b = await chromium.launch();
const open = async (w, h, dsf, { html, script = true } = {}) => {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dsf, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  for (const u of WORKERS) await p.route(u, (r) => r.abort());
  // a first visit: the gate (no stored state)
  if (html) await p.route(srv.url, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
  // the first paint: before any script, and before the app's stylesheet (it is moved to the end of <body>)
  if (!script) await p.route(/\/assets\/index-[^/]*\.(js|css)$/, (r) => r.abort());
  await p.goto(srv.url);
  return { ctx, p };
};
const fonts = (p) => p.evaluate(async () => { await document.fonts.ready; await Promise.all([document.fonts.load('600 34px "Bodoni Moda Variable"'), document.fonts.load('500 17px "Instrument Sans Variable"')]); });

// ---------- 1. the gate: the lockup at 1x, 2x and 3x, and the pendant ----------
// The lockup is photographed at each pixel ratio a phone has, so each screen gets one drawn for it, not a resampled one.
let pendant, box;
const shots = {};
for (const dsf of [3, 2, 1]) {
  const { ctx, p } = await open(W, H, dsf);
  await p.waitForSelector('.co[data-phase="gate"] .co-pic [data-co-name]', { timeout: 20000 });
  await fonts(p);
  const at = await p.evaluate(() => {
    const name = document.querySelector('.co-pic [data-co-name]');
    const line = name.parentElement.querySelector('.co-room-name');
    // the words' own extent (the lines are as wide as the stack)
    const ink = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
    const a = ink(name), z = ink(line);
    const top = name.parentElement.getBoundingClientRect().top;
    const left = Math.min(a.left, z.left), right = Math.max(a.right, z.right);
    return { top, cx: (left + right) / 2, w: Math.max(innerWidth / 2 - left, right - innerWidth / 2) * 2, h: line.getBoundingClientRect().bottom - top, text: `${name.textContent} ${line.textContent}` };
  });
  if (Math.abs(at.top - Math.round(at.top)) > 0.001) throw new Error(`the lockup does not stand on a whole pixel (${at.top}); the launch picture assumes it does`);
  if (Math.abs(at.cx - W / 2) > 0.5) throw new Error(`the lockup is not centred on the screen (${at.cx}); the launch picture assumes it is`);
  if (!box) {
    box = at;
    const hw = Math.ceil(box.w / 2) + PAD;
    box.clip = { x: W / 2 - hw, y: box.top - PAD, width: 2 * hw, height: Math.ceil(box.h) + 2 * PAD };
    // the pendant's dark drawing: the gate's own markup, without its lit mouth
    pendant = await p.evaluate(() => {
      const svg = document.querySelector('.co-pic .co-lamp-shade').cloneNode(true);
      svg.querySelector('.co-lamp-on')?.remove();
      svg.querySelector('defs')?.remove();
      for (const el of [svg, ...svg.querySelectorAll('*')]) el.removeAttribute('class');
      return svg.outerHTML.replace(/<!--.*?-->/g, '');
    });
  } else if (Math.abs(at.top - box.top) > 0.001) throw new Error('the lockup stands in another place at another pixel ratio');
  // the lockup alone, where it stands, on nothing
  await p.addStyleTag({ content: `html, body, .co-pic { background: transparent !important; }
    body > :not(#root), #root > :not(.co), [data-shell], .backdrop, .wall-live, .wall-still { display: none !important; }
    .co * { animation: none !important; transition: none !important; }
    .co-dark, .co-room, .co-lamp, .co-ui, .co-top, .co-top *, .co-edge, .co-day, .co-title, .sr-only { visibility: hidden !important; }` });
  await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const png = await p.screenshot({ omitBackground: true, clip: box.clip });
  const { channels } = await sharp(png).stats();
  if (channels[3].max === 0) throw new Error(`the capture at ${dsf}x is empty`);
  shots[dsf] = await sharp(png).webp({ lossless: true, effort: 6 }).toBuffer();
  await ctx.close();
}
// the dark wall: shown at 6%, so a small copy of the texture is the same picture
const wall = await sharp(TEXTURE).resize(256, 256, { kernel: 'lanczos3' }).webp({ quality: 70, effort: 6 }).toBuffer();

// ---------- 2. the block: its own CSS, the same geometry as src/coldopen/coldopen.css (.co-dark, .co-lamp, .co-stack) ----------
const { y, width, height } = box.clip;
const fromTop = Math.round(box.top - y) + 34; // the lockup's top stands 34 px over the 40% line (.co-stack)
const mask = 'linear-gradient(to bottom,#000 0%,rgb(0 0 0/.78) 30%,rgb(0 0 0/.32) 58%,transparent 84%)';
const uri = (buf) => `data:image/webp;base64,${buf.toString('base64')}`;
const css = [
  '.boot{display:block;overflow:hidden;background:#0D0B09}',
  `.boot-wall{position:absolute;inset:0;opacity:.06;background:url(${uri(wall)}) 50% 0/440px 440px;-webkit-mask-image:${mask};mask-image:${mask}}`,
  '.boot-lamp{position:absolute;top:0;left:50%;width:64px;margin-left:-32px;height:calc(env(safe-area-inset-top,0px) + 104px);display:flex;flex-direction:column;align-items:center}',
  '.boot-cord{flex:1;width:1.5px;background:rgb(238 233 222/.2)}',
  '.boot-lamp svg{display:block;flex:none;width:64px;height:40px;overflow:visible}',
  // the lockup's middle on a whole pixel, as the gate's stack has it (an even width: round(down, 50%, 1px))
  `.boot-name{position:absolute;left:calc(50% - ${width / 2}px);left:calc(round(down,50%,1px) - ${width / 2}px);top:calc(40% - ${fromTop}px);top:calc(round(down,40%,1px) - ${fromTop}px);width:${width}px;height:${height}px}`,
  // one drawing per pixel ratio, chosen by the screen (an image's srcset is not: Chromium takes the densest
  // candidate it holds in memory, and every data: URL is in memory)
  // (index.html's own rule shows every .boot img: these outweigh it)
  '.boot img.boot-n1,.boot img.boot-n2{display:none}',
  '@media (max-resolution:1.5dppx),(-webkit-max-device-pixel-ratio:1.5){.boot img.boot-n1{display:block}.boot img.boot-n3{display:none}}',
  '@media (min-resolution:1.51dppx) and (max-resolution:2.5dppx),(-webkit-min-device-pixel-ratio:1.51) and (-webkit-max-device-pixel-ratio:2.5){.boot img.boot-n2{display:block}.boot img.boot-n3{display:none}}',
].join('');
const img = (d) => `<img class="boot-name boot-n${d}" alt="N/G12 Iron Room" width="${width}" height="${height}" decoding="sync" src="${uri(shots[d])}" />`;
const block = `<!-- boot:start (tools/gen-boot.mjs) --><div class="boot"><style>${css}</style><i class="boot-wall"></i>`
  + `<div class="boot-lamp"><span class="boot-cord"></span>${pendant}</div>${img(1)}${img(2)}${img(3)}</div><!-- boot:end -->`;

// ---------- 3. the check: the launch picture alone (no script, no stylesheet) against the gate (its controls hidden) ----------
const built = readFileSync(`${DIST ?? new URL('../dist', import.meta.url).pathname}/index.html`, 'utf8');
if (!MARKS.test(built)) throw new Error('the build has no launch picture to replace');
const page = built.replace(MARKS, block);
const worst = [];
for (const [w, h, dsf] of CHECK) {
  const boot = await open(w, h, dsf, { html: page, script: false });
  await boot.p.waitForLoadState('load');
  await boot.p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const a = await boot.p.screenshot();
  await boot.ctx.close();
  const gate = await open(w, h, dsf, { html: page });
  await gate.p.waitForSelector('.co[data-phase="gate"] .co-pic [data-co-name]', { timeout: 20000 });
  await fonts(gate.p);
  // the launch picture has been handed over, and the gate stands as it was painted
  await gate.p.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 5000 });
  await gate.p.addStyleTag({ content: '.co-ui { visibility: hidden !important; }' });
  await gate.p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const g = await gate.p.screenshot();
  await gate.ctx.close();
  const [ra, rg] = await Promise.all([sharp(a).removeAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(g).removeAlpha().raw().toBuffer()]);
  let sum = 0, max = 0, off = 0;
  const diff = Buffer.alloc(rg.length);
  for (let i = 0; i < rg.length; i++) { const d = Math.abs(ra.data[i] - rg[i]); sum += d; if (d > max) max = d; if (d > 8) off++; diff[i] = Math.min(255, d * 8); }
  const r = { size: `${w}x${h}@${dsf}x`, mean: +(sum / rg.length).toFixed(4), max, off };
  worst.push(r);
  if (r.mean > 0.05 || r.off > 60) {
    // what differs, to look at: the launch picture, the gate, and their difference (x8)
    mkdirSync(SEEN, { recursive: true });
    writeFileSync(`${SEEN}/${r.size}-boot.png`, a);
    writeFileSync(`${SEEN}/${r.size}-gate.png`, g);
    await sharp(diff, { raw: { width: ra.info.width, height: ra.info.height, channels: 3 } }).png().toFile(`${SEEN}/${r.size}-diff.png`);
  }
}
await b.close(); srv.stop();
const bad = worst.filter((r) => r.mean > 0.05 || r.off > 60);
if (bad.length) { writeFileSync(`${SEEN}/page.html`, page); throw new Error(`the launch picture and the gate differ (see ${SEEN}): ${JSON.stringify(worst)}`); }

const html = readFileSync(HTML, 'utf8');
const next = MARKS.test(html) ? html.replace(MARKS, block) : html.replace('<div id="root"></div>', `<div id="root">${block}</div>`);
if (next === html && !html.includes(block)) throw new Error('index.html has no place for the launch picture');
writeFileSync(HTML, next);
const kb = (n) => (n / 1024).toFixed(1);
console.log(`launch picture: lockup ${width} x ${height} px (${[1, 2, 3].map((d) => `${d}x ${kb(shots[d].length)} KB`).join(', ')}), wall ${kb(wall.length)} KB, block ${kb(block.length)} KB, "${box.text.replace(/\s+/g, ' ')}"`);
console.log('against the gate:', worst.map((r) => `${r.size} mean ${r.mean} max ${r.max} off ${r.off}`).join('; '));
process.exit(0);
