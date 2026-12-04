// Renders a still of the lit wall for each scene. The app shows these in place of the live wall on a device
// that has no usable graphics chip (src/ambient/index.ts), so the room looks the same there, only motionless.
//   npm run build && node tools/render-wall-stills.mjs [--dist=<folder with a production build>]
// Output: public/assets/iron/still-<scene>.webp, 585 x 1266 (a phone held upright, at the live wall's own density).
// Re-run after changing src/ambient/scenes.ts, shader.ts or the wall textures, then build again.
import { mkdirSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { FIXTURES } from '../qa/fixtures.mjs';

const DIST = process.argv.find((a) => a.startsWith('--dist='))?.slice(7);
const OUT = new URL('../public/assets/iron/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
// scene, fixture, route (src/ambient/scenes.ts decides which scene a route gets)
const SCENES = [
  ['today', 'mid-program', '/'],
  ['week', 'mid-program', '/week'],
  ['progress', 'mid-program', '/body'],
  ['history', 'mid-program', '/history'],
  ['settings', 'mid-program', '/settings'],
  ['exercise', 'mid-program', '/exercise/singleLegRdl'],
  ['session', 'active-session', '/workout'],
  ['summary', 'mid-program', '/summary/2026-12-10-upperB'],
];

const srv = await preview(Number(process.env.PORT ?? 4661), DIST);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
for (const [name, fx, route] of SCENES) {
  const F = FIXTURES[fx];
  // reduced motion makes the wall draw its resting frame: no breath, no flicker, the scene fully eased in
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1.5, serviceWorkers: 'block', reducedMotion: 'reduce' });
  const p = await ctx.newPage();
  await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
  await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
  await p.addInitScript((s) => { localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.qa.softgl', '1'); localStorage.setItem('tempo.v1', JSON.stringify(s)); },
    { ...F.state(), settings: { ...F.state().settings, vibeDay: F.date } });
  await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
  await p.clock.resume();
  await p.goto(`${srv.url}#${route}?date=${F.date}`);
  await p.waitForSelector('canvas.wall-live', { state: 'attached', timeout: 15000 });
  // only the wall: everything else on the page is hidden
  await p.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas.wall-live { visibility: visible !important; opacity: 1 !important; transition: none !important; }' });
  // both materials have to land and settle; two identical frames in a row mean the wall is at rest
  let last = null, png = null;
  for (let i = 0; i < 24; i++) {
    await p.waitForTimeout(500);
    png = await p.screenshot({ type: 'png' });
    if (i >= 4 && last && Buffer.compare(last, png) === 0) break;
    last = png;
  }
  const file = `${OUT}still-${name}.webp`;
  await sharp(png).webp({ quality: 80, effort: 6 }).toFile(file);
  const { mean } = (await sharp(png).stats()).channels[0];
  if (mean < 3) { bad++; console.log(`  ${name}: the frame is black; the wall did not draw`); }
  console.log(`still-${name}.webp  ${Math.round(statSync(file).size / 1024)} KB  mean ${mean.toFixed(1)}`);
  await ctx.close();
}
await b.close(); srv.stop();
process.exit(bad ? 1 : 0);
