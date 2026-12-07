// The page you leave stays on screen until the edge takes it, and the wall holds still under the edge.
//   node qa/cut-frames.mjs [outDir]          (needs a build; DIST=<folder> tests another one, PORT=<port>)
// Progress to Week, second visit: the frames at 50 and 110 ms after the tap, and every frame of the cut's first
// 120 ms, must still show the Progress title where it stood (compared with the title as it was before the tap), and
// the wall behind the page must not have changed its light (its scene changes once the cut is over). Frames are the
// compositor's own (CDP screencast), timed from the tap. Prints one line per frame; exits 1 if any frame fails.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { FIXTURES } from './fixtures.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const OUT = process.argv[2] ?? 'qa/out/cut-frames';
mkdirSync(OUT, { recursive: true });
const srv = await preview(Number(process.env.PORT ?? 4681), process.env.DIST);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const F = FIXTURES['mid-program'];
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: true });
const p = await ctx.newPage();
await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
const st = F.state(); st.settings = { ...st.settings, vibeDay: F.date };
await p.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.qa.softgl', '1'); localStorage.setItem('tempo.v1', JSON.stringify(s)); } }, st);
await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
await p.clock.resume();
let failed = 0;
try {
  await p.goto(`${srv.url}#/?date=${F.date}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(3000);
  const tab = (n) => p.locator('nav[aria-label=Main] >> visible=true').getByRole('link', { name: n }).first();
  // the first visits, so the second is the one measured
  await tab('Week').click(); await p.waitForTimeout(1500);
  await tab('Progress').click(); await p.waitForTimeout(2500);

  const TITLE = { left: 16, top: 24, width: 160, height: 48 };   // "Progress", display-2, top left
  // the wall alone: the right gutter (outside the 20 px page gutter, above the tab bar's fade), where both pages show
  // nothing but the wall. This back move's edge enters from the right, so the gutter is the first thing it crosses:
  // the box then shows the wall through the page it reaches, and only a change of the wall's own light can move it.
  // (Further in, the box would also hold the page being revealed, which is the cut working, not the wall moving.)
  const WALL = { left: 372, top: 600, width: 18, height: 140 };
  const grey = async (buf, r) => (await sharp(buf).extract(r).greyscale().raw().toBuffer());
  const diff = (a, c) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - c[i]); return s / a.length; };
  const before = await p.screenshot();
  const title0 = await grey(before, TITLE);
  const wall0 = await grey(before, WALL);

  // every frame the compositor makes (CDP screencast), each with its time, so 50 and 110 ms are 50 and 110 ms
  const cdp = await ctx.newCDPSession(p);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp * 1000, data: Buffer.from(f.data, 'base64') }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await p.waitForTimeout(300);
  frames.length = 0;
  const t0 = Date.now();
  await tab('Week').click();
  await p.waitForTimeout(500);
  await cdp.send('Page.stopScreencast');
  // 50 and 110 ms after the tap, and through the first half of the cut itself (from the first frame that differs
  // from the page as it stood): the edge comes in from the right, so the title at the left is not reached yet
  const page0 = await grey(before, { left: 0, top: 0, width: 390, height: 780 });
  let start = null;
  for (const f of frames) {
    f.img = await sharp(f.data).resize(390, 844).png().toBuffer();
    if (start == null && diff(page0, await grey(f.img, { left: 0, top: 0, width: 390, height: 780 })) > 0.5) start = f.t;
  }
  const picks = [50, 110].map((ms) => ({ name: `${ms} ms`, f: [...frames].reverse().find((x) => x.t - t0 <= ms) ?? frames[0] }));
  if (start != null) for (const f of frames) if (f.t >= start && f.t - start <= 120) picks.push({ name: `cut +${Math.round(f.t - start)} ms`, f });
  for (const { name, f } of picks) {
    if (!f) { failed++; console.log(`${name}: no frame`); continue; }
    await sharp(f.data).toFile(`${OUT}/progress-to-week-${name.replace(/[^0-9a-z+]+/g, '')}.png`);
    const t = diff(title0, await grey(f.img, TITLE));
    const w = diff(wall0, await grey(f.img, WALL));
    // the title is the same picture (a few levels of grain and breath allowed); the wall has not turned to brick
    const ok = t < 8 && w < 8;
    if (!ok) failed++;
    console.log(`${name.padEnd(13)} (frame at ${Math.round(f.t - t0)} ms): Progress title ${t < 8 ? 'on screen' : 'MISSING'} (diff ${t.toFixed(1)}), wall ${w < 8 ? 'still' : 'CHANGED'} (diff ${w.toFixed(1)})`);
  }
} finally {
  await ctx.close(); await b.close(); srv.stop?.();
}
console.log(failed ? `${failed} frame(s) failed` : 'the page you leave holds, and the wall holds still');
process.exit(failed ? 1 : 0);
