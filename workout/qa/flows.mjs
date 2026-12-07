// End-to-end checks of what must never break, driven through the real interface of a production build.
//   node qa/flows.mjs [outDir] [--videos]          (needs `npm run build`; DIST=<folder> tests another build)
//
// 1. logging   Seeds two weeks of history, starts today's session from Today and logs sets through the session
//              screen (a heavier set, an extra rep, then sets as shown), passing every record moment and rest on the
//              way. After every set it checks that the stored set is exactly what the screen showed. Then it
//              finishes, and checks the stored session set by set, that every earlier session, weigh-in and habit
//              is untouched, and that History and Today show the new session.
// 2. resume    Leaves a session for later, resumes it from Today with every logged set intact, then discards it
//              (two taps) and checks nothing else in storage changed.
// 3. vibe      Classic opens straight on Today; Cold Open opens on its gate and, after the tap, lands on Today and
//              marks the day as seen; the Settings control switches between the two.
// 4. videos    (--videos) Loads the build under the live site's address, because the demo Worker answers only that
//              origin, opens an exercise and waits for its demo to play. One real call to the Worker; the media
//              token is never printed.
// Exit code 1 if any check fails. Results are also written to <outDir>/flows.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium, preview } from '../scripts/lib/serve.mjs';
import { FIXTURES } from './fixtures.mjs';

const OUT = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'qa/out/flows';
const VIDEOS = process.argv.includes('--videos');
mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 4681);
const srv = await preview(PORT, process.env.DIST);
const results = [];
const check = (flow, name, ok, detail = '') => { results.push({ flow, name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${flow}: ${name}${detail ? `  (${detail})` : ''}`); };
const KEY = 'tempo.v1';
const block = async (p) => {
  await p.route('https://temp-mw.noahgaudette77.workers.dev/**', (r) => r.abort());
  await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
};
const b = await chromium.launch();

async function open(fx, route, { settings = {}, seedOnce = true } = {}) {
  const F = FIXTURES[fx];
  const st = F.state();
  st.settings = { ...st.settings, vibeDay: F.date, ...settings };
  for (const [k, v] of Object.entries(settings)) if (v === undefined) delete st.settings[k];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', hasTouch: true });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await block(p);
  await p.addInitScript(([s, once]) => {
    if (once && sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('tempo.reset.2026-11-28', '1');
    localStorage.setItem('tempo.v1', JSON.stringify(s));
  }, [st, seedOnce]);
  await p.clock.install({ time: new Date(`${F.date}T15:00:00Z`) });
  await p.clock.resume();
  await p.goto(`${srv.url}#${route}?date=${F.date}`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1800);
  return { ctx, p, seed: st, errors, date: F.date };
}
const stored = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), KEY);
/** wait until the stored state satisfies `test`, for up to `ms` */
async function until(p, test, ms = 3000) {
  const t0 = Date.now();
  let s = await stored(p);
  while (!test(s) && Date.now() - t0 < ms) { await p.waitForTimeout(100); s = await stored(p); }
  return s;
}
const doneKeys = (s) => (s?.active ? s.active.exercises.flatMap((e, i) => e.sets.map((x, j) => (x.done ? `${i}.${j}` : null)).filter(Boolean)) : []);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const visible = async (loc) => { try { return await loc.first().isVisible(); } catch { return false; } };
/** What the session screen shows for the set about to be logged: { weight, reps } read from the numerals' labels. */
async function shown(p) {
  const read = async (kind) => {
    const el = p.locator(`button[data-numeral="${kind}"]`).first();
    if (!(await visible(el))) return null;
    const m = /,\s*(-?[\d.]+)\s/.exec((await el.getAttribute('aria-label')) ?? '');
    return m ? Number(m[1]) : null;
  };
  return { weight: await read('weight'), reps: await read('reps') };
}
/** Pass whatever stands between one set and the next: a record moment, the rest, a move to the next exercise. */
async function clearBetween(p) {
  for (let i = 0; i < 6; i++) {
    await p.waitForTimeout(450);
    const cont = p.getByRole('button', { name: /^Continue$/ });
    if (await visible(cont)) { await cont.first().click(); continue; }
    const ready = p.getByRole('button', { name: /^I[’']m ready$/ });
    if (await visible(ready)) { await ready.first().click(); continue; }
    if (await visible(p.getByRole('button', { name: /^Log set/ }))) return 'log';
    const next = p.getByRole('button', { name: /^Next exercise$/ });
    if (await visible(next)) { await next.first().click(); continue; }
  }
  return (await visible(p.getByRole('button', { name: /^Log set/ }))) ? 'log' : 'none';
}

// ------------------------------------------------------------------------------------------------- 1. logging
{
  const F = 'logging';
  const { ctx, p, seed, errors } = await open('mid-program', '/');
  const title = (await p.locator('main h1, main .td-title').first().textContent().catch(() => ''))?.trim() ?? '';
  await p.getByRole('button', { name: /^Start workout$/ }).first().click();
  const started = await until(p, (s) => !!s?.active, 4000);
  check(F, 'Start workout opens a session in storage', !!started?.active, started?.active ? `${started.active.dayKey}, ${started.active.exercises.length} exercises` : 'no active session stored');
  await p.waitForSelector('button[data-numeral="reps"]', { timeout: 6000 }).catch(() => {});
  const logged = [];
  let bad = 0;
  for (let n = 0; n < 7; n++) {
    if (n === 0) { const up = p.getByRole('button', { name: 'Increase Weight' }); if (await visible(up)) { await up.first().click(); await p.waitForTimeout(250); } }
    if (n === 1) { const up = p.getByRole('button', { name: 'Increase Reps' }); if (await visible(up)) { await up.first().click(); await p.waitForTimeout(250); } }
    const before = await stored(p);
    const want = await shown(p);
    const log = p.getByRole('button', { name: /^Log set/ });
    if (!(await visible(log))) { check(F, `set ${n + 1}: the Log set button is there`, false, 'not visible'); break; }
    await log.first().click();
    const after = await until(p, (s) => doneKeys(s).length > doneKeys(before).length, 3000);
    const fresh = doneKeys(after).filter((k) => !doneKeys(before).includes(k));
    if (fresh.length !== 1) { bad++; check(F, `set ${n + 1}: exactly one set is marked done`, false, `${fresh.length} changed`); }
    else {
      const [i, j] = fresh[0].split('.').map(Number);
      const got = after.active.exercises[i].sets[j];
      const ok = (want.weight == null || got.weight === want.weight) && got.reps === want.reps;
      if (!ok) bad++;
      logged.push({ i, j, id: after.active.exercises[i].exerciseId, weight: got.weight, reps: got.reps });
      check(F, `set ${n + 1} stored as shown`, ok, `${after.active.exercises[i].exerciseId} set ${j + 1}: shown ${want.weight ?? '-'} x ${want.reps}, stored ${got.weight} x ${got.reps}`);
    }
    if ((await clearBetween(p)) !== 'log') break;
  }
  const live = await stored(p);
  const sessionId = live?.active?.id;
  await p.getByRole('button', { name: /^Finish workout$/ }).first().click();
  // with sets still to log, finishing is a press and hold (600 ms): hold it for 700
  await p.getByRole('button', { name: /^(Finish session|Hold to finish)$/ }).first().click({ delay: 700 });
  await p.waitForFunction(() => location.hash.startsWith('#/summary/'), null, { timeout: 6000 }).catch(() => {});
  check(F, 'Finish session lands on the summary', (await p.evaluate(() => location.hash)).startsWith('#/summary/'), await p.evaluate(() => location.hash.split('?')[0]));
  const end = await until(p, (s) => !s?.active, 3000);
  check(F, 'no session is left open', !end?.active);
  const saved = end?.sessions?.find((s) => s.id === sessionId);
  check(F, 'the session is stored once', !!saved && end.sessions.filter((s) => s.id === sessionId).length === 1, `${end?.sessions?.length} sessions (seeded ${seed.sessions.length})`);
  if (saved) {
    const mism = logged.filter((l) => { const x = saved.exercises[l.i]?.sets[l.j]; return !x || !x.done || x.weight !== l.weight || x.reps !== l.reps; });
    check(F, `every logged set is in the stored session (${logged.length})`, !mism.length, mism.length ? JSON.stringify(mism).slice(0, 160) : `${logged.map((l) => `${l.weight}x${l.reps}`).join(', ')}`);
    check(F, 'the stored session has a finish time', typeof saved.finishedAt === 'number' && saved.finishedAt >= saved.startedAt);
  }
  const lost = seed.sessions.filter((s) => !same(s, end?.sessions?.find((x) => x.id === s.id)));
  check(F, 'every earlier session is unchanged', !lost.length, lost.length ? `${lost.length} changed or missing` : `${seed.sessions.length} checked`);
  check(F, 'weigh-ins unchanged', same(seed.body, end?.body), `${seed.body.length} entries`);
  check(F, 'habits unchanged', same(seed.habits, end?.habits));
  const dropped = Object.keys(seed.settings).filter((k) => !(k in (end?.settings ?? {})));
  check(F, 'no setting was dropped', !dropped.length, dropped.join(', '));
  // the summary is a focus screen with no tab bar: Done leaves it
  const doneBtn = p.getByRole('button', { name: /^Done$/ });
  check(F, 'the summary has a Done action', await visible(doneBtn));
  if (await visible(doneBtn)) { await doneBtn.first().click(); await p.waitForTimeout(1400); }
  await p.locator('nav[aria-label=Main] >> visible=true').getByRole('link', { name: 'History' }).first().click({ timeout: 8000 });
  await p.waitForTimeout(1600);
  const hist = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  check(F, 'History lists the new session', !!title && hist.includes(title), title ? `looked for "${title}"` : 'Today had no title to look for');
  await p.locator('nav[aria-label=Main] >> visible=true').getByRole('link', { name: 'Today' }).first().click();
  await p.waitForTimeout(1600);
  const toSummary = await p.locator(`main a[href*="#/summary/${encodeURIComponent(sessionId ?? '')}"], main a[href*="#/summary/${sessionId}"]`).count();
  check(F, 'Today shows the session as done, linked to its summary', toSummary > 0);
  check(F, 'no page errors', !errors.length, errors.slice(0, 2).join(' | '));
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------- 2. resume and discard
{
  const F = 'resume';
  const { ctx, p, seed, errors } = await open('active-session', '/workout');
  const start = await stored(p);
  const doneAtStart = doneKeys(start);
  await p.getByRole('button', { name: /^Finish workout$/ }).first().click();
  await p.getByRole('button', { name: /^Leave for now$/ }).first().click();
  await p.waitForFunction(() => !location.hash.startsWith('#/workout'), null, { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(1200);
  const left = await stored(p);
  check(F, 'Leave for now keeps the session open with its sets', !!left?.active && same(doneKeys(left), doneAtStart), `${doneKeys(left).length} sets done`);
  const resume = p.getByRole('button', { name: /^Resume session$/ });
  check(F, 'Today offers Resume session', await visible(resume));
  if (await visible(resume)) {
    await resume.first().click();
    await p.waitForTimeout(1400);
    check(F, 'Resume opens the session again', (await p.evaluate(() => location.hash)).startsWith('#/workout'));
  }
  await p.getByRole('button', { name: /^Finish workout$/ }).first().click();
  await p.getByRole('button', { name: /^Discard/ }).first().click();
  await p.waitForTimeout(300);
  const armed = await stored(p);
  check(F, 'the first Discard tap only arms it', !!armed?.active);
  await p.getByRole('button', { name: /^Discard/ }).first().click();
  const gone = await until(p, (s) => !s?.active, 3000);
  check(F, 'the second Discard tap removes the open session', !gone?.active);
  check(F, 'discarding leaves every stored session as it was', same(seed.sessions, gone?.sessions), `${gone?.sessions?.length} sessions`);
  check(F, 'and every weigh-in', same(seed.body, gone?.body));
  check(F, 'no page errors', !errors.length, errors.slice(0, 2).join(' | '));
  await ctx.close();
}

// ------------------------------------------------------------------------------------------------- 3. vibe
{
  const F = 'vibe';
  {
    const { ctx, p, errors } = await open('mid-program', '/', { settings: { vibe: 'classic', vibeDay: undefined } });
    check(F, 'Classic: no intro on the first open of the day', (await p.locator('.co').count()) === 0);
    check(F, 'Classic: Today is on screen', await visible(p.getByRole('button', { name: /^Start workout$/ })));
    check(F, 'Classic: no page errors', !errors.length, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
  {
    const { ctx, p, errors, date } = await open('mid-program', '/', { settings: { vibe: 'cold', vibeDay: undefined } });
    check(F, 'Cold Open: the gate shows on the first open of the day', (await p.locator('.co[data-phase="gate"]').count()) === 1);
    await p.mouse.click(195, 520);
    await p.waitForFunction(() => !document.querySelector('.co'), null, { timeout: 6000 }).catch(() => {});
    check(F, 'Cold Open: after the tap it lands on Today', (await p.locator('.co').count()) === 0 && (await visible(p.getByRole('button', { name: /^Start workout$/ }))));
    const s = await until(p, (x) => x?.settings?.vibeDay === date, 2000);
    check(F, 'Cold Open: the day is marked as seen', s?.settings?.vibeDay === date, s?.settings?.vibeDay);
    check(F, 'Cold Open: no page errors', !errors.length, errors.slice(0, 2).join(' | '));
    await ctx.close();
  }
  {
    const { ctx, p } = await open('mid-program', '/settings');
    const find = async (name) => {
      for (const loc of [p.getByRole('radio', { name }), p.getByRole('button', { name }), p.getByRole('tab', { name }), p.getByText(name)]) if (await visible(loc)) return loc.first();
      return null;
    };
    const classic = await find(/^Classic$/);
    check(F, 'Settings has a Classic choice', !!classic);
    if (classic) {
      await classic.click();
      const s = await until(p, (x) => x?.settings?.vibe === 'classic', 2000);
      check(F, 'choosing Classic stores it', s?.settings?.vibe === 'classic');
      const cold = await find(/^Cold Open$/);
      check(F, 'Settings has a Cold Open choice', !!cold);
      if (cold) {
        await cold.click();
        const t = await until(p, (x) => x?.settings?.vibe !== 'classic', 2000);
        check(F, 'choosing Cold Open stores it', t?.settings?.vibe !== 'classic', String(t?.settings?.vibe));
      }
    }
    await ctx.close();
  }
}

// ------------------------------------------------------------------------------------------------- 4. videos
if (VIDEOS) {
  const F = 'videos';
  const SITE = 'https://noahgaudette77-art.github.io/Noah/';
  const vb = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' } : undefined });
  const ctx = await vb.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', ignoreHTTPSErrors: true });
  const p = await ctx.newPage();
  // the live site's address, served from this build
  await p.route(`${SITE}**`, async (route) => {
    const u = new URL(route.request().url());
    const r = await fetch(`${srv.url}${u.pathname.slice('/Noah/'.length)}`);
    await route.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: Buffer.from(await r.arrayBuffer()) });
  });
  await p.route('https://tempo-backup.noahgaudette77.workers.dev/**', (r) => r.abort());
  const Fx = FIXTURES['mid-program'];
  const st = Fx.state(); st.settings = { ...st.settings, vibeDay: Fx.date };
  await p.addInitScript((s) => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('tempo.reset.2026-11-28', '1'); localStorage.setItem('tempo.v1', JSON.stringify(s)); } }, st);
  const hosts = new Set();
  p.on('request', (r) => { try { const u = new URL(r.url()); if (!u.hostname.endsWith('github.io')) hosts.add(u.hostname); } catch { /* ignore */ } });
  // the fixture's day, so the intro has already been seen and nothing covers the page
  await p.clock.install({ time: new Date(`${Fx.date}T15:00:00Z`) });
  await p.clock.resume();
  await p.goto(`${SITE}#/exercise/singleLegRdl?date=${Fx.date}`);
  const played = await p.waitForFunction(() => { const v = document.querySelector('main video'); return !!v && v.readyState >= 2 && v.currentTime > 0; }, null, { timeout: 25000 }).then(() => true, () => false);
  const info = await p.evaluate(() => { const v = document.querySelector('main video'); if (!v) return null; const u = new URL(v.currentSrc || v.src || 'about:blank'); return { host: u.hostname, w: v.videoWidth, h: v.videoHeight, t: +v.currentTime.toFixed(2) }; });
  check(F, 'an exercise demo streams and plays', played, info ? `from ${info.host}, ${info.w}x${info.h}, at ${info.t} s` : 'no video element');
  check(F, 'the demo Worker was asked for it', hosts.has('temp-mw.noahgaudette77.workers.dev'), [...hosts].join(', '));
  await p.screenshot({ path: `${OUT}/video.png` });
  await ctx.close(); await vb.close();
}

await b.close(); srv.stop();
const failed = results.filter((r) => !r.ok);
writeFileSync(`${OUT}/flows.json`, JSON.stringify({ passed: results.length - failed.length, failed: failed.length, results }, null, 2));
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
process.exit(failed.length ? 1 : 0);
