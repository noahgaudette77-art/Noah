// Records key animations as compositor frames (CDP screencast, ~16 ms) and samples, per frame: frame time, long tasks,
// overall luminance (flash check) and the scale/opacity of tracked elements (overshoot check).
// Usage: node polish/motion-check.mjs [outDir]   env: CPU=4 for 4x CPU throttle
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { TODAY, seed } from './seed.mjs';
const sharp = createRequire(import.meta.url)('sharp');
const OUT = process.argv[2] ?? 'polish/frames';
const CPU = Number(process.env.CPU ?? 1);
mkdirSync(OUT, { recursive: true });
const srv = await preview(4345);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

const SCEN = [
  ['tab-today-week', '/', async (p) => p.getByRole('link', { name: 'Week' }).last().click()],
  ['push-week-day', '/week', async (p) => p.locator('a[href^="#/day/"]').nth(2).click()],
  ['session-start', '/', async (p) => p.getByRole('button', { name: /Start Upper A/ }).click()],
  ['set-stamp', '/workout', async (p) => p.getByRole('button', { name: /Log set 1 without the timer/ }).click(), true],
  ['habit-tick', '/', async (p) => { const c = p.locator('section', { hasText: 'Fuel and recover' }).last(); await c.scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await c.getByRole('checkbox').nth(2).click(); }],
  ['summary-open', '/history', async (p) => { await p.getByRole('button', { expanded: false }).first().click(); await p.waitForTimeout(500); await p.getByRole('button', { name: /Open summary/ }).first().click(); }],
];
const report = {};
for (const [name, route, act, needsSession] of SCEN) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
  const data = seed(); if (process.env.CLEAN) data.settings.clean = true;
  await p.addInitScript(([d]) => {
    if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1');
    const n = new Date(); d.settings.coldOpen = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.v1', JSON.stringify(d));
  }, [data]);
  await p.goto(`${srv.url}#/?date=${TODAY}`); await p.waitForTimeout(2200);
  if (needsSession) { await p.getByRole('button', { name: /Start Upper A/ }).click(); await p.waitForTimeout(4000); }
  else if (route !== '/') { await p.evaluate((r) => { location.hash = r; }, route); await p.waitForTimeout(1500); }
  const cdp = await ctx.newCDPSession(p);
  if (CPU > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
  await p.evaluate(() => {
    const w = window; w.__s = { frames: [], long: [], inp: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.interactionId) w.__s.inp = Math.max(w.__s.inp, Math.round(e.duration)); }).observe({ type: 'event', durationThreshold: 16, buffered: false });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__s.long.push(`${Math.round(e.duration)}ms@${Math.round(e.startTime - (w.__t0 ?? 0))}`); }).observe({ type: 'longtask', buffered: false });
    let last = performance.now();
    const loop = (t) => {
      const st = [...document.querySelectorAll('.stamp')].map((el) => { const m = getComputedStyle(el).transform; const sc = m === 'none' ? 1 : Math.hypot(...m.slice(7, -1).split(',').slice(0, 2).map(Number)); return +sc.toFixed(3); });
      w.__s.frames.push({ dt: +(t - last).toFixed(1), st }); last = t;
      if (w.__s.frames.length < 140) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  const frames = [];
  cdp.on('Page.screencastFrame', async (f) => { frames.push(f); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
  await p.waitForTimeout(150);
  await p.evaluate(() => { window.__t0 = performance.now(); });
  await act(p);
  await p.waitForTimeout(1600 * Math.max(1, CPU / 2));
  await cdp.send('Page.stopScreencast');
  const s = await p.evaluate(() => window.__s);
  mkdirSync(`${OUT}/${name}`, { recursive: true });
  const lum = [];
  for (let i = 0; i < frames.length; i++) {
    const buf = Buffer.from(frames[i].data, 'base64');
    writeFileSync(`${OUT}/${name}/${String(i).padStart(3, '0')}.jpg`, buf);
    const st = await sharp(buf).greyscale().stats();
    lum.push(+st.channels[0].mean.toFixed(1));
  }
  const dts = s.frames.slice(2).map((f) => f.dt);
  const jank = dts.filter((d) => d > 34).length;
  const flashes = lum.slice(1).map((l, i) => Math.abs(l - lum[i])).filter((d) => d > 18).length;
  const stamps = s.frames.flatMap((f) => f.st);
  const minStamp = stamps.length ? Math.min(...stamps.filter((v) => v > 0.5)) : null;
  report[name] = { frames: frames.length, p95dt: +[...dts].sort((x, y) => x - y)[Math.floor(dts.length * 0.95)]?.toFixed(1), jankFrames: jank, longTasks: s.long, lumJumps: flashes, lumRange: [Math.min(...lum), Math.max(...lum)], stampMinScale: minStamp, inp: s.inp };
  console.log(name.padEnd(16), JSON.stringify(report[name]));
  await ctx.close();
}
writeFileSync(`${OUT}/report${CPU > 1 ? `-cpu${CPU}` : ''}.json`, JSON.stringify(report, null, 1));
await b.close(); srv.stop();
