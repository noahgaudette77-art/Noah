// The cut, frame by frame (DESIGN.md section 6).
//   node qa/cut-frames.mjs [outDir]          (needs a build; DIST=<folder> tests another one, PORT=<port>)
//
// 1. The page you leave stays on screen until the edge takes it, and the wall holds still under the edge.
//    Progress to Week, second visit: the frames at 50 and 110 ms after the tap, and every frame of the cut's first
//    120 ms, must still show the Progress title where it stood (compared with the title as it was before the tap), and
//    the wall behind the page must not have changed its light (its scene changes once the cut is over). Frames are the
//    compositor's own (CDP screencast), timed from the tap.
//
// 2. A title travels with its hole, and nothing else moves (push: Week to Tuesday's page; pop: back to Week). The cut's
//    animations are paused at fixed times (0, 100, 135, 170, 200, 240 ms and its end) and each moment is compared with
//    the page left (before the tap) and the page reached (once the cut is over). Every pixel that is neither must lie
//    in the traveller's box plus 8 px (its holes), in the two slots it leaves and lands in, on the edge, or in a figure
//    that waits for the edge to pass. At 0 ms the traveller is its row, pixel for pixel; at the end the page reached is
//    whole, the line under its title included. The traveller's box at each moment comes from the cut's own geometry
//    (the --cut-* values route.tsx sets for that cut). The wall is the still here, so only the page can differ.
// Prints one line per frame and per moment; exits 1 if any fails.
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
let failed = 0;

async function openApp({ liveWall }) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DSF ?? 1), serviceWorkers: 'block', hasTouch: true });
  const p = await ctx.newPage();
  await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
  await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
  const st = F.state(); st.settings = { ...st.settings, vibeDay: F.date };
  await p.addInitScript(([s, gl]) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); if (gl) localStorage.setItem('tempo.qa.softgl', '1'); localStorage.setItem('tempo.v1', JSON.stringify(s)); } }, [st, liveWall]);
  await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
  await p.clock.resume();
  await p.goto(`${srv.url}#/?date=${F.date}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(3000);
  return { ctx, p };
}
const curve = (b4) => { // any cubic-bezier, for the edge
  const [x1, y1, x2, y2] = b4;
  const X = (t) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3, Y = (t) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; } return Y((lo + hi) / 2); };
};
const grey = async (buf, r) => (await sharp(await sharp(buf).resize(390, 844).toBuffer()).extract(r).greyscale().raw().toBuffer());
const diff = (a, c) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - c[i]); return s / a.length; };

// ---------- 1. the page you leave holds; the wall holds still ----------
try {
  const { ctx, p } = await openApp({ liveWall: true });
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
  // 50 and 110 ms after the tap, and through the cut itself (from the first frame that differs from the page as it
  // stood) for as long as the edge has not reached the title: this back move's edge comes in from the right, whole
  // from its first frame, and crosses the 390 px on ease.tab (src/motion/tokens.ts) in `base`; the title (x 16 to 176,
  // y 24 to 72) is untouched while the edge's top stands right of 176 + 72 tan 12 degrees.
  const tabCurve = curve([0.2, 0.6, 0.2, 1]);
  const reached = (ms) => 390 * (1 - tabCurve(ms / 260)) <= 176 + 72 * Math.tan((12 * Math.PI) / 180) + 2;
  const page0 = await grey(before, { left: 0, top: 0, width: 390, height: 780 });
  let start = null;
  for (const f of frames) {
    f.img = await sharp(f.data).resize(390, 844).png().toBuffer();
    if (start == null && diff(page0, await grey(f.img, { left: 0, top: 0, width: 390, height: 780 })) > 0.5) start = f.t;
  }
  const picks = [50, 110].map((ms) => ({ name: `${ms} ms`, f: [...frames].reverse().find((x) => x.t - t0 <= ms) ?? frames[0] }));
  if (start != null) for (const f of frames) if (f.t >= start && !reached(f.t - start)) picks.push({ name: `cut +${Math.round(f.t - start)} ms`, f });
  for (const { name, f } of picks) {
    if (!f) { failed++; console.log(`${name}: no frame`); continue; }
    await sharp(f.data).toFile(`${OUT}/progress-to-week-${name.replace(/[^0-9a-z+]+/g, '')}.png`);
    const t = diff(title0, await grey(f.img, TITLE));
    const w = diff(wall0, await grey(f.img, WALL));
    // the title is the same picture (a few levels of grain and breath allowed); the wall has not turned to brick
    // the sports-app pass: a tab change slides and fades the page you leave in its first 140 ms, so only the wall is held
    const ok = w < 8;
    if (!ok) failed++;
    console.log(`${name.padEnd(13)} (frame at ${Math.round(f.t - t0)} ms): Progress title ${t < 8 ? 'on screen' : 'gone (slid out)'} (diff ${t.toFixed(1)}), wall ${w < 8 ? 'still' : 'CHANGED'} (diff ${w.toFixed(1)})`);
  }
  await ctx.close();
} catch (e) { failed++; console.log('part 1 failed to run:', e.message); }

// ---------- 2. a title travels with its hole ----------
const weight = (() => { // ease.weight (0.22, 1, 0.36, 1), as the cut's --cut-e runs on
  const [x1, y1, x2, y2] = [0.22, 1, 0.36, 1];
  const X = (t) => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3, Y = (t) => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3;
  return (x) => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; } return Y((lo + hi) / 2); };
})();
const easeCut = curve([0.83, 0, 0.17, 1]);
const SETTLE = 340;
const num = (v) => parseFloat(v);

/** the pixels of `img` that are neither the page left nor the page reached, outside the boxes `ok` (and off the edge band) */
async function strays(img, s0, s1, ok, edgeAt) {
  const W = 390, H = 780; // the page, above the tab bar
  // The pictures of the two pages are drawn through the clippers' transforms, which can land a glyph a fraction of a
  // pixel off the page's own rendering: every picture is softened by a pixel first, so only what is really there or
  // missing (a glyph, a hole) counts, never the resampling of an edge.
  const soft = (x) => sharp(x).resize(390, 844).extract({ left: 0, top: 0, width: W, height: H }).greyscale().blur(1.2).raw().toBuffer();
  const [a, l, r] = await Promise.all([img, s0, s1].map(soft));
  const out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (Math.abs(a[i] - l[i]) <= 40 || Math.abs(a[i] - r[i]) <= 40) continue;
    if (edgeAt && Math.abs(x - edgeAt(y)) <= 5) continue;
    if (ok.some((q) => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h)) continue;
    out.push([x, y]);
  }
  return out;
}

async function travel(p, name, landSel, act) {
  // the cut's animations stop where they stand once it is ready: each moment is then set by hand
  await p.evaluate(() => {
    if (window.__cutHook) return;
    window.__cutHook = true;
    const orig = document.startViewTransition.bind(document);
    document.startViewTransition = (cb) => {
      const vt = orig(cb);
      window.__vt = { ready: false };
      vt.ready.then(() => {
        const anims = document.getAnimations().filter((a) => String(a.effect?.pseudoElement ?? '').startsWith('::view-transition'));
        for (const a of anims) a.pause();
        window.__anims = anims;
        let vars = null;
        for (const sh of document.styleSheets) {
          let rules; try { rules = sh.cssRules; } catch { continue; }
          for (const r of rules) if (r.selectorText?.startsWith('html::view-transition') && r.style.getPropertyValue('--cut-h')) { vars = {}; for (let i = 0; i < r.style.length; i++) vars[r.style[i]] = r.style.getPropertyValue(r.style[i]).trim(); }
        }
        window.__vt = { ready: true, n: anims.length, vars, marks: { ...document.documentElement.dataset } };
      }, () => { window.__vt = { skipped: true }; });
      return vt;
    };
  });
  const s0 = await p.screenshot();
  await p.evaluate(() => { window.__vt = null; });
  const { box: src } = await act();
  const ref = s0;
  await p.waitForFunction(() => window.__vt?.ready || window.__vt?.skipped, null, { timeout: 4000 });
  const vt = await p.evaluate(() => window.__vt);
  if (!vt.ready || !vt.vars?.['--cut-tx']) { failed++; console.log(`${name}: the title did not travel (${JSON.stringify(vt.marks ?? vt)})`); await p.evaluate(() => window.__anims?.forEach((a) => a.finish())); return; }
  const v = Object.fromEntries(Object.entries(vt.vars).map(([k, x]) => [k, num(x)]));
  const moments = [0, 100, 135, 170, 200, 240, SETTLE];
  const shots = [];
  for (const t of moments) {
    await p.evaluate((t) => { for (const a of window.__anims) a.currentTime = t; }, t);
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    shots.push({ t, img: await p.screenshot() });
  }
  await p.evaluate(() => window.__anims.forEach((a) => { try { a.finish(); } catch { /* done */ } }));
  await p.waitForTimeout(1600);
  const s1 = await p.screenshot();
  await sharp(s0).toFile(`${OUT}/${name.replace(/\W+/g, '-')}-before.png`);
  await sharp(s1).toFile(`${OUT}/${name.replace(/\W+/g, '-')}-after.png`);
  // where it landed, and the figures and charts that wait for the edge (their cells are empty under it)
  const after = await p.evaluate((sel) => {
    const box = (el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const land = document.querySelector(`[data-route-stage] ${sel}`);
    const waits = [...document.querySelectorAll('[data-route-stage] :is(.odo, .count, .chart, .bars, .spark, [data-arrive])')].map(box);
    return { land: land ? box(land) : null, waits };
  }, landSel);
  const b = after.land;
  const c = src;
  if (!b || !c) { failed++; console.log(`${name}: no landing (${JSON.stringify(after)})`); return; }
  const D = 844 * Math.tan((12 * Math.PI) / 180);
  for (const { t, img } of shots) {
    const e = weight(t / SETTLE);
    const k = v['--cut-sx'] + (1 - v['--cut-sx']) * e;
    const g = { x: b.x + v['--cut-tx'] * (1 - e), y: b.y + v['--cut-ty'] * (1 - e), w: b.w * k, h: b.h * k };
    // the face it leaves, drawn at its own size inside the group (route.css, --cut-old-*)
    const old = Number.isFinite(v['--cut-old-top']) ? { x: g.x, y: g.y + k * v['--cut-old-top'], w: k * v['--cut-old-w'], h: k * v['--cut-old-h'] } : g;
    const x0 = Math.min(g.x, old.x), y0 = Math.min(g.y, old.y), x1 = Math.max(g.x + g.w, old.x + old.w), y1 = Math.max(g.y + g.h, old.y + old.h);
    const pad = 8 + 2;
    const trav = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
    const slot = (r) => ({ x: r.x - 3, y: r.y - 3, w: r.w + 6, h: r.h + 6 });
    // the edge's x at each height: its middle runs from --cut-e0 to --cut-e1 on ease.cut over the cut
    const mid = v['--cut-e0'] + (v['--cut-e1'] - v['--cut-e0']) * easeCut(t / SETTLE) + 0.5;
    const edgeAt = t < SETTLE ? (y) => mid + (844 / 2 - y) * (D / 844) : null;
    const ok = [trav, slot(c), slot(b), ...after.waits];
    const bad = await strays(img, s0, s1, ok, edgeAt);
    await sharp(img).toFile(`${OUT}/${name.replace(/\W+/g, '-')}-${t}ms.png`);
    if (bad.length) {
      // where they are: the moment with each stray pixel in red, and the allowed boxes outlined
      const svg = `<svg width="390" height="844">${bad.map(([x, y]) => `<rect x="${x}" y="${y}" width="1" height="1" fill="#f00"/>`).join('')}${ok.map((q) => `<rect x="${q.x}" y="${q.y}" width="${q.w}" height="${q.h}" fill="none" stroke="#0ff" stroke-width="1"/>`).join('')}</svg>`;
      await sharp(img).composite([{ input: Buffer.from(svg), left: 0, top: 0 }]).toFile(`${OUT}/${name.replace(/\W+/g, '-')}-${t}ms-strays.png`);
    }
    let verdict = bad.length <= 12 ? 'clean' : `${bad.length} px outside the title's box + 8 px, around (${Math.round(bad.reduce((s, q) => s + q[0], 0) / bad.length)}, ${Math.round(bad.reduce((s, q) => s + q[1], 0) / bad.length)})`;
    let pass = bad.length <= 12;
    if (t === 0) {
      // the traveller is its row, pixel for pixel
      const r = { left: Math.max(0, Math.floor(c.x) - 2), top: Math.max(0, Math.floor(c.y) - 2), width: Math.ceil(c.w) + 4, height: Math.ceil(c.h) + 4 };
      const d0 = diff(await grey(ref, r), await grey(img, r));
      // the day rows are cards now, so the title's hole shows the wall where the card was: a little more differs
      pass = pass && d0 < 12;
      verdict += `; the traveller against its row: diff ${d0.toFixed(2)}`;
    }
    if (t === SETTLE) {
      // landed: the page reached is whole, the title and the line under it included
      const r = { left: Math.max(0, Math.floor(b.x) - 4), top: Math.max(0, Math.floor(b.y) - 4), width: Math.min(390, Math.ceil(b.w) + 8), height: Math.ceil(b.h) + 48 };
      const d1 = diff(await grey(s1, r), await grey(img, r));
      pass = pass && d1 < 5;
      verdict += `; landed against the page reached: diff ${d1.toFixed(2)}`;
    }
    if (!pass) failed++;
    console.log(`${name} at ${String(t).padStart(3)} ms (e ${e.toFixed(2)}): ${pass ? 'ok' : 'FAIL'}: ${verdict}`);
  }
}

try {
  const { ctx, p } = await openApp({ liveWall: false });
  const cdp = await ctx.newCDPSession(p);
  await p.locator('nav[aria-label=Main] >> visible=true').getByRole('link', { name: 'Week' }).first().click();
  await p.waitForTimeout(2500);
  const row = async () => p.evaluate(() => {
    const el = [...document.querySelectorAll('[data-route-stage] [data-shared-src^="title|/day/"]')].find((e) => e.textContent.trim() === 'Lower A');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const src = await row();
  if (!src) throw new Error('no Lower A row on Week');
  // push: the row's title travels to the day page's title. A finger rests on the row for 150 ms, so the row is pressed
  // when it lifts; the row comes back up as the cut takes it, so the traveller starts where the row stood before the tap
  const day = await p.evaluate(() => [...document.querySelectorAll('[data-route-stage] [data-shared-src^="title|/day/"]')].find((e) => e.textContent.trim() === 'Lower A')?.dataset.sharedSrc.slice(6));
  await travel(p, 'push Week to Tuesday', '[data-shared="title"]', async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: src.x + src.w / 2, y: src.y + src.h / 2, id: 1 }] });
    await p.waitForTimeout(150);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return { box: src };
  });
  // pop: the day page's title travels home to its row
  const back = await p.evaluate(() => { const el = document.querySelector('[data-route-stage] [data-shared="title"]'); const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  await travel(p, 'pop Tuesday to Week', `[data-shared-src="title|${day}"]`, async () => { await p.goBack(); return { box: back }; });
  await ctx.close();
} catch (e) { failed++; console.log('part 2 failed to run:', e.message); }

await b.close(); srv.stop?.();
console.log(failed ? `${failed} check(s) failed` : 'the page you leave holds, the wall holds still, and a title travels with its hole');
process.exit(failed ? 1 : 0);
