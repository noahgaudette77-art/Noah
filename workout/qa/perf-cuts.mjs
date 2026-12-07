// Main-thread cost of every move in the app, on a slowed CPU.
//   node qa/perf-cuts.mjs [outDir] [--rate=4]       (needs `npm run build`; DIST=<folder> tests another build)
// For each move it reports the long tasks (over 50 ms) between the tap and one second later, the longest gap
// between two animation frames, and any layout shift. Each target is found before its clock starts. The wall runs as
// it does on a device without a usable graphics chip (a still), so the numbers are the app's own script, style and
// layout work.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { FIXTURES } from './fixtures.mjs';

const OUT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'qa/out/perf';
const RATE = Number(process.argv.find((a) => a.startsWith('--rate='))?.slice(7) ?? 4);
mkdirSync(OUT, { recursive: true });

const srv = await preview(Number(process.env.PORT ?? 4671), process.env.DIST);
const b = await chromium.launch();
const F = FIXTURES['mid-program'];
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
const st = F.state(); st.settings = { ...st.settings, vibeDay: F.date };
await p.addInitScript((s) => {
  if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.v1', JSON.stringify(s)); }
  window.__lt = []; window.__ls = []; window.__gap = 0; window.__watch = false;
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); } catch { /* not supported */ }
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__ls.push([e.startTime, e.value]); }).observe({ type: 'layout-shift', buffered: true }); } catch { /* not supported */ }
  let last = 0;
  const tick = (t) => { if (window.__watch && last) window.__gap = Math.max(window.__gap, t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}, st);
await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
await p.clock.resume();
await p.goto(`${srv.url}#/?date=${F.date}`);
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(6000); // launch settles and every page chunk has been fetched
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });

const rows = [];
// Each move's target is found and measured before its clock starts, then tapped where it stands: Playwright's own
// search for it (getByRole walks the document's whole accessibility tree and reads every candidate's style, which at
// 4x is a long task of its own, and a longer one the more pages are kept mounted) is not the app's work.
const at = async (loc) => {
  const bb = await loc.boundingBox();
  if (!bb) throw new Error('no box');
  return () => p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
};
async function move(name, find) {
  let act;
  try { act = await find(); } catch (e) { rows.push({ name, error: String(e).slice(0, 90) }); return; }
  const t0 = await p.evaluate(() => { window.__gap = 0; window.__watch = true; return performance.now(); });
  try { await act(); } catch (e) { rows.push({ name, error: String(e).slice(0, 90) }); return; }
  await p.waitForTimeout(1100);
  const r = await p.evaluate((t) => {
    window.__watch = false;
    const lt = window.__lt.filter(([s]) => s >= t - 5 && s <= t + 1000).map(([s, d]) => [Math.round(s - t), Math.round(d)]);
    const ls = window.__ls.filter(([s]) => s >= t && s <= t + 1000).reduce((a, [, v]) => a + v, 0);
    return { lt, ls: +ls.toFixed(4), gap: Math.round(window.__gap) };
  }, t0);
  rows.push({ name, long: r.lt.map(([, d]) => d), at: r.lt.map(([s]) => s), worst: Math.max(0, ...r.lt.map(([, d]) => d)), gap: r.gap, shift: r.ls });
}
const tab = (n) => () => at(p.locator('nav[aria-label=Main] >> visible=true').getByRole('link', { name: n }).first());
// the page on screen (the tabs visited before stay mounted, unseen, behind it)
const onStage = (sel) => p.locator(`[data-route-stage] ${sel}`).first();

await move('tab: Today to Week', tab('Week'));
await move('tab: Week to Progress', tab('Progress'));
await move('tab: Progress to History', tab('History'));
await move('tab: History to Settings', tab('Settings'));
await move('tab: Settings to Today', tab('Today'));
await move('tab: Today to Progress (second visit)', tab('Progress'));
await move('tab: Progress to Week (second visit)', tab('Week'));
await move('push: Week to a day', () => at(onStage('a[href^="#/day/"]')));
await move('pop: back to Week', async () => () => p.goBack());
await move('tab: Week to Today', tab('Today'));
await move('session: Start workout', () => at(p.getByRole('button', { name: /Start workout|Resume session/ }).first()));
const resting = async () => (await p.getByRole('button', { name: /ready|Skip/i }).count()) > 0;
await move('log a set', () => at(p.getByRole('button', { name: /^Log set/ })));
// in a superset the rest comes after the last exercise of the pair: log until it opens
for (let i = 0; i < 3 && !(await resting()); i++) await move('log the next set (superset partner)', () => at(p.getByRole('button', { name: /^Log set/ })));
await move('rest: ready', () => at(p.getByRole('button', { name: /ready|Skip/i }).first()));

await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
const worst = Math.max(0, ...rows.map((r) => r.worst ?? 0));
const over = rows.filter((r) => (r.worst ?? 0) > 50).length;
const summary = { cpu_slowdown: RATE, moves: rows.length, moves_with_a_long_task: over, worst_long_task_ms: worst, total_layout_shift: +rows.reduce((a, r) => a + (r.shift ?? 0), 0).toFixed(4), rows, errors: errs.slice(0, 5) };
writeFileSync(`${OUT}/cuts.json`, JSON.stringify(summary, null, 2));
console.log(`CPU slowed ${RATE}x. Long tasks (ms) within 1 s of each move; longest frame gap; layout shift.`);
for (const r of rows) console.log(r.error ? `${r.name.padEnd(38)} FAILED ${r.error}` : `${r.name.padEnd(38)} ${(r.long.length ? r.long.join(' + ') : 'none').padEnd(22)} gap ${String(r.gap).padStart(4)}  shift ${r.shift}`);
console.log(`${over} of ${rows.length} moves have a long task; the worst is ${worst} ms.${errs.length ? ` Page errors: ${errs.slice(0, 3).join(' | ')}` : ''}`);
await ctx.close(); await b.close(); srv.stop();
process.exit(0);
