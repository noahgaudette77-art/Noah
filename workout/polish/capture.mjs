// Captures every screen and state at three phone sizes, 3x, plus each state's visible text.
// Usage: node polish/capture.mjs <outDir>   (needs `npm run build` first)
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { TODAY, seed } from './seed.mjs';

const OUT = process.argv[2] ?? 'polish/baseline';
const ONLY = process.env.ONLY?.split(',');
mkdirSync(OUT, { recursive: true });
const VPS = [{ tag: '390', w: 390, h: 844 }, { tag: '430', w: 430, h: 932 }, { tag: '375', w: 375, h: 667 }].filter((v) => !process.env.VP || process.env.VP.split(',').includes(v.tag));
const DSF = Number(process.env.DSF ?? 3);
const STATES = [
  ['today', '/'], ['week', '/week'], ['progress', '/body'], ['history', '/history', async (p) => { await p.getByRole('button', { expanded: false }).first().click(); }],
  ['settings', '/settings'], ['exercise', '/exercise/bulgarian'], ['day-bike', '/day/2026-12-16'],
  ['workout', '/', async (p) => { await p.getByRole('button', { name: /Start Upper A/ }).click(); }],
  ['summary', '/summary/2026-12-10-upperB'],
  ['empty-today', '/', null, { fresh: true, date: '2026-11-27' }],
  ['empty-history', '/history', null, { fresh: true, date: '2026-11-27' }],
].filter(([n]) => !ONLY || ONLY.includes(n));

const srv = await preview(Number(process.env.PORT ?? 4330));
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const text = {};
const computed = {};
for (const vp of VPS) {
  for (const [name, route, act, opt = {}] of STATES) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: DSF, serviceWorkers: 'block', reducedMotion: process.env.REDUCED ? 'reduce' : 'no-preference' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error(`[${vp.tag}/${name}]`, e.message));
    await page.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
    const data = seed();
    if (process.env.CLEAN) data.settings.clean = true;
    await page.addInitScript(([d, fresh]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('tempo.reset.2026-11-28', '1');
      localStorage.setItem('tempo.v1', JSON.stringify(fresh ? { ...d, sessions: [], body: [], habits: {} } : d));
    }, [data, !!opt.fresh]);
    await page.clock.setFixedTime(new Date(`${opt.date ?? TODAY}T15:00:00Z`));
    await page.goto(`${srv.url}#${route}?date=${opt.date ?? TODAY}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(2600);
    if (act) { await act(page); await page.waitForTimeout(1800); }
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${vp.tag}-${name}.png`, fullPage: true, animations: 'disabled' });
    text[`${vp.tag}-${name}`] = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
    computed[`${vp.tag}-${name}`] = await page.evaluate(() => {
      const out = new Set();
      const cols = (v) => (v.match(/rgba?\([^)]*\)|#[0-9a-f]{3,8}/gi) ?? []).join(',');
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none') continue;
        out.add(`c:${cs.color}`); out.add(`bg:${cs.backgroundColor}`);
        if (cs.backgroundImage !== 'none' && !cs.backgroundImage.startsWith('url(')) out.add(`bgi:${cs.backgroundImage}`);
        out.add(`bd:${cs.borderTopColor}`);
        if (cs.boxShadow !== 'none') out.add(`sh:${cols(cs.boxShadow)}`);
        if (cs.textShadow !== 'none') out.add(`ts:${cols(cs.textShadow)}`);
        if (el instanceof SVGElement) { out.add(`fill:${cs.fill}`); out.add(`stroke:${cs.stroke}`); }
        if (el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) out.add(`font:${cs.fontFamily}|${cs.fontSize}|${cs.fontWeight}|${cs.fontStyle}|${cs.textTransform}|${cs.letterSpacing}`);
        if (cs.position === 'fixed' && cs.pointerEvents === 'none') out.add(`overlay:${el.className}|${cs.opacity}|${cs.mixBlendMode}|${cs.filter}`);
      }
      return [...out].sort();
    });
    await ctx.close();
  }
}
writeFileSync(`${OUT}/text.json`, JSON.stringify(text, null, 1));
writeFileSync(`${OUT}/computed.json`, JSON.stringify(computed));
await browser.close();
srv.stop();
console.log(`${Object.keys(text).length} captures in ${OUT}`);
