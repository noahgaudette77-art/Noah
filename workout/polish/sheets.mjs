// Contact sheets: for each screen, the frames at 0, 100, 250, 500 and 1000 ms after the action that brings it in,
// plus the resting frame (3.5 s), from compositor frames (CDP screencast). Run from the app folder of any build.
// Usage: node polish/sheets.mjs <outDir> [scenario,...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { TODAY, seed } from './seed.mjs';
const sharp = createRequire(import.meta.url)('sharp');
const [OUT, ONLY] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const TIMES = [0, 100, 250, 500, 1000];

const tab = (name) => async (p) => p.getByRole('link', { name }).last().click();
const SCEN = {
  coldopen: { from: null, act: null, times: [0, 250, 600, 1000, 1500], rest: 2600 },
  today: { from: '/week', act: tab('Today') },
  workout: { from: '/', act: async (p) => p.getByRole('button', { name: /Start Upper A/ }).click() },
  set: { from: 'workout', act: async (p) => p.getByRole('button', { name: /Log set 1 without the timer/ }).click(), times: [0, 60, 120, 250, 500], rest: 1600 },
  rest: { from: 'workout', act: async (p) => p.getByRole('button', { name: /Log set 1 without the timer/ }).click(), times: [0, 250, 600, 1200, 2400], rest: 5200 },
  week: { from: '/', act: tab('Week') },
  progress: { from: '/', act: tab('Progress') },
  history: { from: '/', act: tab('History') },
  settings: { from: '/', act: async (p) => p.getByRole('link', { name: /settings/i }).first().click() },
  summary: { from: '/history', act: async (p) => { await p.getByRole('button', { expanded: false }).first().click(); await p.waitForTimeout(400); await p.getByRole('button', { name: /Open summary/ }).first().click(); }, times: [0, 250, 500, 1000, 1600], rest: 3500 },
};

const srv = await preview(Number(process.env.PORT ?? 4401));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [name, sc] of Object.entries(SCEN)) {
  if (ONLY && !ONLY.split(',').includes(name)) continue;
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
  await p.addInitScript(([d, cold]) => {
    if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1');
    localStorage.setItem('tempo.reset.2026-11-28', '1');
    const n = new Date(); d.settings.coldOpen = cold ? '' : `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
    localStorage.setItem('tempo.v1', JSON.stringify(d));
  }, [seed(), name === 'coldopen']);
  const cdp = await ctx.newCDPSession(p);
  const frames = [];
  cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  let t0;
  if (name === 'coldopen') {
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
    t0 = Date.now();
    await p.goto(`${srv.url}#/?date=${TODAY}`);
  } else {
    await p.goto(`${srv.url}#${sc.from === 'workout' ? '/' : sc.from}?date=${TODAY}`);
    await p.waitForTimeout(2600);
    if (sc.from === 'workout') { await p.getByRole('button', { name: /Start Upper A/ }).click(); await p.waitForTimeout(4000); }
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80, everyNthFrame: 1 });
    await p.waitForTimeout(300);
    // time zero is the real pointerdown in the page, not when Playwright started trying to click
    await p.evaluate(() => { window.__tap = 0; addEventListener('pointerdown', () => { if (!window.__tap) window.__tap = Date.now(); }, { capture: true }); });
    await sc.act(p);
    t0 = (await p.evaluate(() => window.__tap)) || Date.now();
  }
  await p.waitForTimeout(sc.rest ?? 3500);
  await cdp.send('Page.stopScreencast');
  const restShot = await p.screenshot();
  const times = sc.times ?? TIMES;
  const pick = (ms) => { const target = t0 + ms; let best = frames[0]; for (const f of frames) { if (f.t <= target + 8) best = f; } return best ? Buffer.from(best.data, 'base64') : restShot; };
  const panels = [...times.map((ms) => pick(ms)), restShot];
  const labels = [...times.map((ms) => `${ms} ms`), 'rest'];
  const W = 240, H = Math.round(844 * W / 390);
  const ims = await Promise.all(panels.map((x) => sharp(x).resize(W, H).toBuffer()));
  const lab = (t, i) => Buffer.from(`<svg width="${W}" height="22"><rect width="${W}" height="22" fill="black"/><text x="8" y="16" font-family="sans-serif" font-size="14" fill="white">${name} · ${t}</text></svg>`);
  await sharp({ create: { width: (W + 4) * ims.length, height: H + 22, channels: 3, background: '#000' } })
    .composite([...ims.map((x, i) => ({ input: x, left: i * (W + 4), top: 22 })), ...labels.map((t, i) => ({ input: lab(t, i), left: i * (W + 4), top: 0 }))])
    .png().toFile(`${OUT}/${name}.png`);
  writeFileSync(`${OUT}/${name}.frames.txt`, String(frames.length));
  console.log(name, frames.length, 'frames');
  await ctx.close();
}
await b.close(); srv.stop();
