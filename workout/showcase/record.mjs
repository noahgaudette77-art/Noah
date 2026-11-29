// Records a scripted ~30 s walkthrough of the app (390x844 at 2x) into showcase/. Not part of the app bundle.
// Usage: npm run build && node showcase/record.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { TODAY, seed } from '../polish/seed.mjs';
const srv = await preview(4381);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
const p = await ctx.newPage();
await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
const d = seed(); d.habits[TODAY] = { kcal: true };
await p.addInitScript((x) => { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); x.settings.coldOpen = ''; localStorage.setItem('tempo.v1', JSON.stringify(x)); }, d);
const w = (ms) => p.waitForTimeout(ms);
const scroll = async (y, ms = 900) => { await p.evaluate(([to, t]) => { const s = scrollY, t0 = performance.now(); const e = (k) => 1 - Math.pow(1 - k, 3); const f = (n) => { const k = Math.min(1, (n - t0) / t); scrollTo(0, s + (to - s) * e(k)); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }, [y, ms]); await w(ms + 150); };
// compositor frames at 2x with their timestamps, assembled into a constant 30 fps video afterwards
mkdirSync('showcase/tmp', { recursive: true });
const cdp = await ctx.newCDPSession(p);
const frames = [];
cdp.on('Page.screencastFrame', (f) => { const i = frames.length; writeFileSync(`showcase/tmp/${String(i).padStart(5, '0')}.jpg`, Buffer.from(f.data, 'base64')); frames.push(f.metadata.timestamp); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
await p.goto(`${srv.url}#/?date=${TODAY}`);
await w(3300);                                   // cold open, Today
await scroll(1450, 1400); await w(500);
const card = p.locator('section', { hasText: 'Fuel and recover' }).last();
await card.scrollIntoViewIfNeeded(); await w(400);
for (const i of [1, 2, 3]) { await card.getByRole('checkbox').nth(i).click(); await w(900); }  // 2/4, 3/4, 4/4
await w(700);
await scroll(0, 900);
await p.getByRole('link', { name: 'Week' }).last().click(); await w(1300);
await p.locator('a[href^="#/day/"]').nth(3).click(); await w(1500);
await p.goBack(); await w(1100);
await p.getByRole('link', { name: 'Progress' }).last().click(); await w(1500);
await scroll(900, 1300); await w(600);
await p.getByRole('link', { name: 'History' }).last().click(); await w(1400);
await p.getByRole('link', { name: 'Today' }).last().click(); await w(1100);
await p.getByRole('button', { name: /Start Upper A/ }).click(); await w(2400);
await p.getByRole('button', { name: /Log set 1 without the timer/ }).click(); await w(3400);
await cdp.send('Page.stopScreencast');
await ctx.close(); await b.close(); srv.stop();
const list = frames.map((t, i) => `file '${String(i).padStart(5, '0')}.jpg'\nduration ${Math.max(0.001, (frames[i + 1] ?? t + 0.033) - t).toFixed(4)}`).join('\n');
writeFileSync('showcase/tmp/list.txt', `${list}\nfile '${String(frames.length - 1).padStart(5, '0')}.jpg'\n`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'showcase/tmp/list.txt', '-vf', 'fps=30,scale=780:-2', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '34', '-row-mt', '1', 'showcase/tempo-walkthrough.webm']);
rmSync('showcase/tmp', { recursive: true });
console.log('showcase/tempo-walkthrough.webm');
