// Lists interactive elements smaller than 44x44 CSS px (hit area) on each screen.
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { TODAY, seed } from './seed.mjs';
const srv = await preview(4341);
const b = await chromium.launch();
const routes = [['today', '/'], ['week', '/week'], ['progress', '/body'], ['history', '/history'], ['settings', '/settings'], ['exercise', '/exercise/bulgarian'], ['workout', '/', true]];
let total = 0;
for (const [n, r, start] of routes) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (x) => x.abort());
  await p.addInitScript((d) => { if (sessionStorage.getItem('s')) return; sessionStorage.setItem('s', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.v1', JSON.stringify(d)); }, seed());
  await p.goto(`${srv.url}#${r}?date=${TODAY}`); await p.waitForTimeout(2200);
  if (start) { await p.getByRole('button', { name: /Start Upper A/ }).click(); await p.waitForTimeout(1500); }
  const small = await p.evaluate(() => [...document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=checkbox], input, select, summary')].filter((e) => {
    const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || e.closest('.sr-only') || e.classList.contains('sr-only')) return false;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) return false;
    const pad = parseFloat(getComputedStyle(e, '::after').getPropertyValue('--hit') || '0');
    return r.width + pad < 44 || r.height + pad < 44;
  }).map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName.toLowerCase()} ${Math.round(r.width)}x${Math.round(r.height)} "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}"`; }));
  total += small.length;
  console.log(`${n}: ${small.length}${small.length ? '\n  ' + [...new Set(small)].join('\n  ') : ''}`);
  await ctx.close();
}
console.log('total', total);
await b.close(); srv.stop();
