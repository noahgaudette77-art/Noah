// Baseline captures: every screen and state at three phone sizes, plus a recording of the intro.
//   node qa/capture.mjs <outDir> [--sizes=390,430,360] [--only=today,rest,...] [--no-video]
// Each state is saved as <size>-<name>-fold.png (what you see first) and, for scrolling pages, <size>-<name>-full.png.
// The intro is saved as frames (intro-*.png) and a video (intro.webm) at 390x844.
import { mkdirSync, renameSync } from 'node:fs';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { FIXTURES } from './fixtures.mjs';

const OUT = process.argv[2] ?? 'qa/out/capture';
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const SIZES = (arg('sizes') ?? '390,430,360').split(',');
const ONLY = arg('only')?.split(',');
const VIDEO = !process.argv.includes('--no-video');
const DIM = { 390: [390, 844], 430: [430, 932], 360: [360, 740] };
mkdirSync(OUT, { recursive: true });

const logSet = (p) => p.getByRole('button', { name: /^Log set/ }).click();
// [name, fixture, route, action after load, { full: capture the whole page too, pre: before navigation }]
const STATES = [
  ['today', 'mid-program', '/', null, { full: true }],
  ['today-first', 'first-run', '/', null, { full: true }],
  ['today-empty', 'empty-started', '/', null, { full: true }],
  ['today-active', 'active-session', '/', null, { full: true }],
  ['week', 'mid-program', '/week', null, { full: true }],
  ['day', 'mid-program', '/day/2026-12-19', null, { full: true }],
  ['progress', 'mid-program', '/body', null, { full: true }],
  ['progress-empty', 'first-run', '/body', null, { full: true }],
  ['history', 'mid-program', '/history', null, { full: true }],
  ['history-empty', 'first-run', '/history', null, { full: true }],
  ['settings', 'mid-program', '/settings', null, { full: true }],
  ['exercise', 'mid-program', '/exercise/singleLegRdl', null, { full: true }],
  ['session', 'active-session', '/workout', null, { full: true }],
  ['set-logged', 'active-session', '/workout', async (p) => { await logSet(p); await p.waitForTimeout(140); }],
  ['rest', 'active-session', '/workout', async (p) => { await logSet(p); await p.waitForTimeout(1700); }],
  // the record mounts about 160 ms after the tap: the shot is 1.6 s into it, when its three lines are at rest, and the
  // sentence must be on screen (it resolves into the rest at 2.2 s)
  ['pr', 'active-session', '/workout', async (p) => {
    await p.getByRole('button', { name: 'Increase Weight' }).first().click(); await p.waitForTimeout(200); await logSet(p); await p.waitForTimeout(1800);
    const seen = await p.locator('.rec-line').first().evaluate((el) => {
      let o = 1;
      for (let e = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
      return o > 0.95 && el.getBoundingClientRect().height > 0 && !!el.textContent?.trim();
    }).catch(() => false);
    if (!seen) throw new Error('the record sentence is not visible 1.6 s into the record');
  }],
  ['summary', 'mid-program', '/summary/2026-12-10-upperB', null, { full: true }],
  // loading: hold the Progress chunk back so the skeleton shows
  ['loading', 'mid-program', '/body', null, { pre: async (p) => { await p.route('**/assets/Body-*.js', async (r) => { await new Promise((res) => setTimeout(res, 6000)); await r.continue().catch(() => {}); }); }, wait: 900 }],
  // error: the Progress chunk fails to load
  ['error', 'mid-program', '/body', null, { pre: async (p) => { await p.route('**/assets/Body-*.js', (r) => r.abort()); }, wait: 1800 }],
  // offline: lose the connection, then open an exercise
  ['offline', 'mid-program', '/', async (p, ctx) => { await ctx.setOffline(true); await p.evaluate(() => { window.dispatchEvent(new Event('offline')); location.hash = '#/exercise/singleLegRdl'; }); await p.waitForTimeout(1600); }],
].filter(([n]) => !ONLY || ONLY.includes(n));

const srv = await preview(Number(process.env.PORT ?? 4611), process.env.DIST);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const block = async (p) => { await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort()); await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort()); };
const seed = (p, st) => p.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.qa.softgl', '1'); localStorage.setItem('tempo.v1', JSON.stringify(s)); } }, st);
const problems = [];

for (const sz of SIZES) {
  const [w, h] = DIM[sz];
  for (const [name, fx, route, act, opt = {}] of STATES) {
    const F = FIXTURES[fx];
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await block(p);
    // the short intro (the full one waits for a tap and is recorded separately)
    await seed(p, { ...F.state(), settings: { ...F.state().settings, vibeDay: F.date } });
    await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
    await p.clock.resume();
    if (opt.pre) await opt.pre(p);
    await p.goto(`${srv.url}#${route}?date=${F.date}`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(opt.wait ?? 2600);
    try { if (act) await act(p, ctx); } catch (e) { problems.push(`${sz}-${name}: ${String(e).slice(0, 120)}`); }
    await p.screenshot({ path: `${OUT}/${sz}-${name}-fold.png` });
    if (opt.full) await p.screenshot({ path: `${OUT}/${sz}-${name}-full.png`, fullPage: true });
    if (errs.length && name !== 'error') problems.push(`${sz}-${name}: ${errs.join(' | ').slice(0, 200)}`);
    await ctx.close();
  }
}

// the intro, first open of the day: frames and a recording
if (!ONLY || ONLY.includes('intro')) {
  const F = FIXTURES['mid-program'];
  const st = F.state(); st.settings = { ...st.settings, coldOpen: '', sound: false };
  delete st.settings.vibeDay;
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: true, ...(VIDEO ? { recordVideo: { dir: `${OUT}/vid`, size: { width: 390, height: 844 } } } : {}) });
  const p = await ctx.newPage();
  await block(p);
  await seed(p, st);
  await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
  await p.clock.resume();
  await p.goto(`${srv.url}#/?date=${F.date}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1800);
  await p.screenshot({ path: `${OUT}/intro-0-gate.png` });
  await p.mouse.click(195, 500);
  const t0 = Date.now();
  for (const ms of [300, 700, 1100, 1500, 1900, 2300, 2700, 3200, 3800, 4400, 5200, 6400]) {
    await p.waitForTimeout(Math.max(0, ms - (Date.now() - t0)));
    await p.screenshot({ path: `${OUT}/intro-${String(ms).padStart(4, '0')}.png` });
  }
  await p.waitForTimeout(600);
  const v = p.video();
  await ctx.close();
  if (v) renameSync(await v.path(), `${OUT}/intro.webm`);
}

console.log(problems.length ? `problems:\n${problems.join('\n')}` : 'no page errors');
await b.close(); srv.stop?.(); process.exit(0);
