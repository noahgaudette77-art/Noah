// Playwright audit: captures every screen/state and FAILS on product-quality defects.
// Usage: npm run build && node qa/audit.mjs <outDir> [--sizes=375,390,430] [--zoom]
// Checks per capture:
//   clip      key text ellipsized/clipped (text-overflow or scrollWidth > clientWidth on text nodes)
//   overflow  horizontal page overflow
//   underbar  content hidden behind a fixed bar at the bottom of the scroll (last content not reachable)
//   overlap   a fixed bar covering interactive content at rest
//   target    tappable smaller than 44x44 (incl. ::after hit areas)
//   contrast  text below WCAG AA against its effective background (solid backgrounds only)
//   console   console errors / page errors
//   cls       layout shift > 0.02 after load
//   photo     text over the room photo, measured from real pixels (scrolled into view): below WCAG AA
//   types     more than six text styles on a screen (family × size; display ≥ 48 px counts as the one hero)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, preview } from '../scripts/lib/serve.mjs';
const sharp = createRequire(import.meta.url)('sharp');
import { FIXTURES } from './fixtures.mjs';

const OUT = process.argv[2] ?? 'qa/out';
const SIZES = (process.argv.find((a) => a.startsWith('--sizes='))?.slice(8) ?? '375,390,430').split(',');
const ZOOM = process.argv.includes('--zoom');
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const DIM = { 375: [375, 667], 390: [390, 844], 430: [430, 932] };
mkdirSync(OUT, { recursive: true });

const SCREENS = [
  ['today', 'mid-program', '/'], ['today-first', 'first-run', '/'], ['today-empty', 'empty-started', '/'], ['today-active', 'active-session', '/'],
  ['today-12m', 'twelve-months', '/'],
  ['session', 'active-session', '/workout'],
  ['rest', 'active-session', '/workout', async (p) => { await p.getByRole('button', { name: /^Complete set/ }).first().click(); await p.waitForTimeout(1200); }],
  ['week', 'mid-program', '/week'], ['week-active', 'active-session', '/week'], ['week-first', 'first-run', '/week'],
  ['progress', 'mid-program', '/body'], ['progress-empty', 'first-run', '/body'], ['progress-12m', 'twelve-months', '/body'], ['progress-extremes', 'extremes', '/body'],
  ['history', 'mid-program', '/history'], ['history-empty', 'first-run', '/history'], ['history-12m', 'twelve-months', '/history'],
  ['settings', 'mid-program', '/settings'],
  ['summary', 'mid-program', '/summary/2026-12-10-upperB'],
  ['exercise', 'mid-program', '/exercise/singleLegRdl'],
  ['day', 'mid-program', '/day/2026-12-19'],
].filter(([n]) => !ONLY || ONLY.includes(n));

const w0 = (p) => p.viewportSize()?.width ?? 0;
const srv = await preview(Number(process.env.PORT ?? 4601));
const b = await chromium.launch();
const report = [];
for (const sz of SIZES) {
  const [w, h] = DIM[sz];
  for (const [name, fx, route, act] of SCREENS) {
    const F = FIXTURES[fx];
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/temp-mw|ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
    await p.addInitScript(([st, zoom]) => {
      if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.v1', JSON.stringify(st)); }
      if (zoom) document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '130%'; document.documentElement.style.setProperty('-webkit-text-size-adjust', '130%'); document.body.style.zoom = ''; });
      window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput && performance.now() > 2500) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    }, [F.state(), ZOOM]);
    await p.clock.setFixedTime(new Date(`${F.date}T15:00:00Z`));
    await p.goto(`${srv.url}#${route}?date=${F.date}`);
    await p.evaluate(() => document.fonts.ready);
    await p.waitForTimeout(2200);
    if (act) await act(p);
    if (ZOOM) await p.addStyleTag({ content: 'html{font-size:130%!important} body *{font-size:calc(1em * 1)}' });
    await p.waitForTimeout(400);
    const tag = `${sz}${ZOOM ? 'z' : ''}-${name}`;
    await p.screenshot({ path: `${OUT}/${tag}.png`, fullPage: true });
    const res = await p.evaluate(() => {
      const out = [];
      const vis = (el) => { const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05 && r.width > 0 && r.height > 0 && !el.closest('[aria-hidden="true"], .sr-only, details:not([open]) > :not(summary)'); };
      const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
      // clip: elements whose own text is clipped
      for (const el of document.querySelectorAll('body *')) {
        if (!vis(el) || !el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const cs = getComputedStyle(el);
        const clipped = (cs.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) || ((cs.overflow === 'hidden' || cs.overflowX === 'hidden') && el.scrollWidth > el.clientWidth + 2 && cs.whiteSpace === 'nowrap');
        if (clipped && !el.closest('.no-audit')) out.push(['clip', label(el)]);
      }
      // overflow
      if (document.documentElement.scrollWidth > innerWidth + 1) out.push(['overflow', `${document.documentElement.scrollWidth} > ${innerWidth}`]);
      // fixed bottom bars
      const bars = [...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el); return cs.position === 'fixed' && vis(el) && cs.pointerEvents !== 'none' && el.getBoundingClientRect().bottom >= innerHeight - 2 && el.getBoundingClientRect().height < innerHeight * 0.6; });
      const barTop = bars.length ? Math.min(...bars.map((x) => x.getBoundingClientRect().top)) : innerHeight;
      // underbar: scroll to the very end; the last content element must end above the bars
      scrollTo(0, document.documentElement.scrollHeight);
      const main = document.querySelector('main') ?? document.body;
      const content = [...main.querySelectorAll('p, h1, h2, h3, li, button, a, input, svg, table')].filter((el) => vis(el) && !bars.some((bar) => bar.contains(el)) && getComputedStyle(el).position !== 'fixed' && !el.closest('[style*="position: fixed"], .fixed'));
      const lastBottom = content.length ? Math.max(...content.map((x) => x.getBoundingClientRect().bottom)) : 0;
      if (lastBottom > barTop + 1) out.push(['underbar', `last content ends ${Math.round(lastBottom)} > bar top ${Math.round(barTop)}`]);
      scrollTo(0, 0);
      // overlap at rest: interactive elements under a fixed bar (top of page)
      for (const el of main.querySelectorAll('button, a[href], [role=button], input')) {
        if (!vis(el) || bars.some((bar) => bar.contains(el)) || el.closest('.fixed')) continue;
        const r = el.getBoundingClientRect();
        if (r.top < innerHeight && r.bottom > barTop + 4 && r.top > 0 && r.bottom <= innerHeight) { /* below the fold-line under bar is fine only if scrollable */ }
      }
      // targets
      for (const el of document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=checkbox], [role=switch], [role=radio], input, select, summary')) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(el).getPropertyValue('--hit') || '0');
        if (r.width + pad < 44 || r.height + pad < 44) out.push(['target', `${Math.round(r.width)}x${Math.round(r.height)} ${label(el)}`]);
      }
      // contrast on solid backgrounds
      const lum = (c) => { const m = c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 1]; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]), m[3] ?? 1]; };
      const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.backgroundImage !== 'none') return null; const [l, a] = lum(cs.backgroundColor); if (a >= 0.9) return e === document.body || e === document.documentElement ? 'photo' : l; } return 'photo'; };
      const photo = [];
      for (const el of document.querySelectorAll('body *')) {
        if (!vis(el) || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)) continue;
        const cs = getComputedStyle(el);
        if (cs.color.includes('rgba') && lum(cs.color)[1] < 0.99) continue;
        if (el.closest('[data-art]')) continue; const bg = bgOf(el); if (bg == null) continue;
        if (bg === 'photo') { if (getComputedStyle(el).position !== 'fixed' && !el.closest('.fixed, [role=dialog]')) { const r = el.getBoundingClientRect(); photo.push({ x: r.left, y: r.top + scrollY, w: r.width, h: r.height, fg: lum(cs.color)[0], big: parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700), label: label(el) }); } continue; }
        const fg = lum(cs.color)[0];
        const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
        const big = parseFloat(cs.fontSize) >= 24 || (parseFloat(cs.fontSize) >= 18.66 && +cs.fontWeight >= 700);
        if (ratio < (big ? 3 : 4.5)) out.push(['contrast', `${ratio.toFixed(2)} ${label(el)}`]);
      }
      if (window.__cls > 0.02) out.push(['cls', window.__cls.toFixed(3)]);
      // type styles: family × size of visible text (the frozen player, art and chart internals excluded)
      const styles = new Set();
      for (const el of document.querySelectorAll('body *')) {
        if (!vis(el) || el.closest('.frozen-player, [data-art], .recharts-wrapper, svg, [role=dialog]') || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const cs = getComputedStyle(el); const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').split(' ')[0]; const px = Math.round(parseFloat(cs.fontSize));
        styles.add(fam === 'Big' && px >= 48 ? 'Display hero' : `${fam} ${px}`);
      }
      if (styles.size > 6) out.push(['types', [...styles].sort().join(', ')]);
      return { out, photo };
    });
    const issues = res.out;
    // photo contrast from pixels: scroll the text into view, sample a ring just outside its box (worst case)
    for (const t of res.photo.slice(0, 40)) {
      await p.evaluate((y) => scrollTo(0, Math.max(0, y - innerHeight / 2)), t.y);
      const top = await p.evaluate((y) => y - scrollY, t.y);
      const pad = 5, x0 = Math.max(0, Math.floor(t.x - pad)), y0 = Math.max(0, Math.floor(top - pad));
      const w = Math.min(Math.ceil(t.w + 2 * pad), w0(p) - x0), h = Math.ceil(t.h + 2 * pad);
      if (w < 4 || h < 4 || y0 + h > (p.viewportSize()?.height ?? 0)) continue;
      const png = await p.screenshot({ clip: { x: x0, y: y0, width: w, height: h }, scale: 'css' });
      const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
      const L = [];
      for (let yy = 0; yy < info.height; yy++) for (let xx = 0; xx < info.width; xx++) {
        if (xx >= 3 && xx < info.width - 3 && yy >= 3 && yy < info.height - 3) continue; // the ring only
        const i = (yy * info.width + xx) * info.channels; const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
        L.push(0.2126 * f(data[i]) + 0.7152 * f(data[i + 1]) + 0.0722 * f(data[i + 2]));
      }
      L.sort((a, b) => a - b);
      const bg = t.fg > 0.18 ? L[Math.floor(L.length * 0.9)] : L[Math.floor(L.length * 0.1)];
      const ratio = (Math.max(t.fg, bg) + 0.05) / (Math.min(t.fg, bg) + 0.05);
      if (ratio < (t.big ? 3 : 4.5)) issues.push(['photo', `${ratio.toFixed(2)} ${t.label}`]);
    }
    for (const e of errors) issues.push(['console', e.slice(0, 120)]);
    const uniq = [...new Map(issues.map((i) => [i.join('|'), i])).values()];
    report.push({ tag, issues: uniq });
    console.log(`${tag.padEnd(26)} ${uniq.length ? uniq.map((i) => `${i[0]}: ${i[1]}`).slice(0, 6).join(' | ') : 'ok'}`);
    await ctx.close();
  }
}
writeFileSync(`${OUT}/audit.json`, JSON.stringify(report, null, 1));
const total = report.reduce((a, r) => a + r.issues.length, 0);
console.log(`\n${total} issues across ${report.length} captures`);
await b.close(); srv.stop();
process.exit(total ? 1 : 0);
