// HISTORY (DESIGN.md section 8: a timeline by week that reveals as it scrolls. Taste board rows 11, 14 and 24).
//
//   the totals     sessions, sets and volume in one ruled row. One colour; the three figures share one size and
//                  shrink together, so nothing is ever cut short.
//   the timeline   grouped by program week under a quiet head (the week, its range, its count). A 1 px rail with a
//                  6 px hollow node for each session (filled amber when a record fell in it), the session's glyph,
//                  its name, one line of figures and a chevron on one centre line.
//   the ledger     a row opens in place: each lift on the left, its sets on the right as `35 lb × 10` cells, a
//                  record marked with the seal glyph, and the way to the summary.
//   the end        weeks beyond the first eight wait behind "Show earlier"; the rail ends where the log began.
//   nothing yet    the same page with the data missing: the totals at zero, this week's head, one hollow node on
//                  the rail, one line and one action.
//
// Motion: the rows on screen arrive in a 40 ms stagger the first time History is shown in a session (decided on
// stage, never while the page is being prepared off screen for its cut); rows below the fold are armed by the first
// scroll and arrive as they enter the viewport, once. A ledger opens with translate alone (the rows after it give
// way on the same clock). Revisits replay nothing. The first screen of rows is drawn with the page; the rest follow
// once the cut is under way, behind a block of their height. Styles: week-history.css.
import { animate } from 'framer-motion';
import { type RefObject, startTransition, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ExecNum } from '../components/ExecNum';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Button, Stat, StatGroup } from '../components/ui';
import { CARDIO, EXERCISES, META, dayForSession } from '../data/program';
import type { DayPlan, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { navigate } from '../lib/router';
import { today } from '../lib/today';
import { addDays, diffDays, fmtShort, fmtWeekday } from '../logic/dates';
import { type PR, sessionPRs } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay } from '../logic/schedule';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { firstReveal } from '../motion/Odometer';
import { cutting, useAfterCut, useOnStage } from '../motion/route';
import { beat, cssEase, ease, ms, reducedMotion } from '../motion/tokens';
import './week-history.css';

/** weeks shown before "Show earlier", and how many each tap adds */
const WEEKS = 8;
/** rows drawn with the page (the first screen at 430 x 932 holds seven); the rest follow once the cut is under way,
 *  BATCH a frame, so no single frame builds the whole list */
const FIRST = 8;
const BATCH = 12;
/** the heights the deferred rows will take, for the block that holds their place (week-history.css) */
const ROW_H = 72, HEAD_H = 60, END_H = 56;
/** the tab bar and its fade: a row has entered once it clears this much of the bottom edge */
const BAR = 72;

interface Entry { plan: DayPlan; sets: number; vol: number; mins: number; prs: PR[] }
interface Group { idx: number; from: string; to: string; sessions: SessionLog[] }

/** a total as a figure that can roll: 138, 3.5k, 1.4M (one decimal once it is abbreviated) */
const figure = (n: number) => (n >= 1e6 ? { value: n / 1e6, decimals: 1, suffix: 'M' } : n >= 1000 ? { value: n / 1000, decimals: 1, suffix: 'k' } : { value: n, decimals: 0, suffix: '' });
/** One form for a set everywhere: `35 lb × 10`; a bodyweight set is its reps. */
const setText = (s: { weight: number; reps: number }) => (s.weight ? `${+s.weight.toFixed(1)} lb × ${s.reps}` : `${s.reps} reps`);
/** a cardio block's name in sentence case: "Incline walk", "Bike intervals" */
const cardioName = (c: string) => { const n = CARDIO[c]?.name ?? (c === 'inclineWalk' ? 'Incline walk' : 'Cardio'); return n.charAt(0) + n.slice(1).toLowerCase(); };
const glyphFor = (s: SessionLog, e: Entry): IconName =>
  e.sets ? (e.plan.art === 'lower' ? 'cat-legs' : 'cat-chest') : s.cardioDone.some((c) => CARDIO[c]?.demo === 'bike') ? 'bike' : e.plan.art === 'cardio' ? 'cat-cardio' : 'walk';
/** a session's figures, worked out by its own row (so a long list is built in slices) */
const entryOf = (sessions: SessionLog[], s: SessionLog): Entry => ({
  plan: dayForSession(s),
  sets: s.exercises.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0),
  vol: s.exercises.reduce((a, e) => a + volume(e), 0),
  mins: s.finishedAt ? sessionMinutes(s) ?? 0 : 0,
  prs: sessionPRs(sessions, s),
});

/** rows that have been shown this session: a revisit replays nothing */
const seen = new Set<string>();

/**
 * The timeline's arrival, decided on stage: a page prepared off screen for its cut waits, so nothing is spent
 * unseen. Arriving by a cut, what is on screen comes with the cut. Opened directly, it arrives in a 40 ms stagger
 * the first time History is shown in a session (as do the weeks "Show earlier" brings in); after that it is simply
 * there. What is below the fold stays as it is until the
 * page first moves, so a capture of the whole page still shows every row; the first scroll arms those rows (out of
 * sight) and each arrives as it clears the tab bar, once. Still under reduced motion.
 */
function useTimelineReveal(root: RefObject<HTMLElement>, key: unknown) {
  const on = useOnStage();
  const runs = useRef(0);
  const first = useRef<boolean | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    const all = () => [...el.querySelectorAll<HTMLElement>('[data-reveal]')];
    const show = (x: HTMLElement) => { seen.add(x.dataset.reveal!); x.removeAttribute('data-wait'); };
    const land = (x: HTMLElement, i: number) => { show(x); x.style.setProperty('--i', String(Math.min(i, 6))); x.setAttribute('data-in', ''); };
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') { all().forEach(show); return; }
    if (first.current == null) first.current = firstReveal('history:timeline');
    // arriving by a cut, the cut is the arrival: what it reveals is simply there
    const stagger = (first.current && !cutting()) || runs.current > 0;
    runs.current++;
    let n = 0;
    for (const x of all()) {
      if (seen.has(x.dataset.reveal!) || x.getBoundingClientRect().top >= window.innerHeight - BAR) continue;
      if (stagger) land(x, n++); else show(x);
    }
    let io: IntersectionObserver | null = null;
    const arm = () => {
      io = new IntersectionObserver((entries) => {
        let k = 0;
        for (const e of [...entries].sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)) {
          const x = e.target as HTMLElement;
          // passed in one jump (a flick to the end): it has been scrolled over, so it is simply there
          const passed = !e.isIntersecting && e.boundingClientRect.bottom <= 0;
          if (!e.isIntersecting && !passed) continue;
          io?.unobserve(x);
          if (passed) show(x); else land(x, k++);
        }
      }, { rootMargin: `0px 0px -${BAR}px 0px` });
      for (const x of all()) {
        if (seen.has(x.dataset.reveal!)) { x.removeAttribute('data-wait'); continue; }
        if (x.getBoundingClientRect().top >= window.innerHeight - BAR) { x.setAttribute('data-wait', ''); io.observe(x); } else show(x);
      }
    };
    window.addEventListener('scroll', arm, { passive: true, once: true });
    return () => { window.removeEventListener('scroll', arm); io?.disconnect(); };
  }, [key, on]); // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * One ledger open at a time, moved with translate alone. A tap records where every row stands, the layout changes
 * at once, and each row then travels from where it stood to where it now belongs (`settle` to open, `base` to
 * close, the weight curve). The opening ledger slides out from behind its row and the closing one slides back
 * behind its own, on the same clock, so the two edges never part. Caught mid-flight, everything turns round from
 * where it is. If the ledger would end under the tab bar, the page moves up on the same clock. Reduced motion:
 * it is simply there, or gone.
 */
function useLedgerFold(root: RefObject<HTMLElement>) {
  const [open, setOpen] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const stood = useRef<Map<Element, number> | null>(null);
  const run = useRef<{ anims: Animation[]; scroll: { stop: () => void } | null } | null>(null);
  const stop = () => {
    const r = run.current;
    run.current = null;
    r?.scroll?.stop();
    for (const a of r?.anims ?? []) a.cancel();
  };
  const toggle = (id: string) => {
    const el = root.current;
    if (el && !reducedMotion() && typeof el.animate === 'function') {
      const m = new Map<Element, number>();
      el.querySelectorAll('[data-flip]').forEach((x) => m.set(x, x.getBoundingClientRect().top));
      stood.current = m;
    }
    stop();
    setClosing(open);
    setOpen(open === id ? null : id);
  };
  useLayoutEffect(() => {
    const el = root.current, was = stood.current;
    stood.current = null;
    if (!el || !was) { setClosing(null); return; }
    const timing = { duration: open ? ms.settle : ms.base, easing: cssEase('weight') };
    const opened = el.querySelector<HTMLElement>('.hx-fold[data-state="open"] > .hx-body');
    const closed = el.querySelector<HTMLElement>('.hx-fold[data-state="closing"] > .hx-body');
    // measured as the layout has it, before anything is offset
    const box = opened?.getBoundingClientRect();
    const head = opened?.closest('.hx-item')?.getBoundingClientRect();
    const anims: Animation[] = [];
    el.querySelectorAll<HTMLElement>('[data-flip]').forEach((x) => {
      const from = was.get(x);
      if (from == null) return;
      const d = from - x.getBoundingClientRect().top;
      if (Math.abs(d) > 0.5) anims.push(x.animate([{ translate: `0 ${d.toFixed(1)}px` }, { translate: '0 0' }], timing));
    });
    if (opened && box) anims.push(opened.animate([{ translate: `0 ${(-box.height).toFixed(1)}px` }, { translate: '0 0' }], timing));
    if (closed) {
      const a = closed.animate([{ translate: '0 0' }, { translate: `0 ${(-closed.offsetHeight).toFixed(1)}px` }], { ...timing, fill: 'forwards' });
      a.onfinish = () => setClosing(null);
      anims.push(a);
    } else setClosing(null);
    // bring the opened ledger above the tab bar, never moving its own row past the page bar
    let scroll: { stop: () => void } | null = null;
    if (box && head) {
      const dy = Math.round(Math.min(box.bottom - (window.innerHeight - BAR - 12), head.top - 68));
      if (dy >= 8) {
        const y0 = window.scrollY;
        const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
        const off = () => { for (const t of events) window.removeEventListener(t, halt, true); };
        const a = animate(0, 1, { duration: timing.duration / 1000, ease: [...ease.weight] as [number, number, number, number], onUpdate: (p) => window.scrollTo(0, y0 + dy * p), onComplete: off });
        // the finger always wins
        const halt = () => { a.stop(); off(); };
        for (const t of events) window.addEventListener(t, halt, { capture: true, passive: true });
        scroll = { stop: halt };
      }
    }
    run.current = { anims, scroll };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stop, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { open, closing, toggle };
}

const rangeOf = (start: string, idx: number) => `${fmtShort(addDays(start, idx * 7))} to ${fmtShort(addDays(start, idx * 7 + 6))}`;

export default function History() {
  const sessions = useStore((s) => s.sessions);
  const start = META.startDate;
  const time = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(WEEKS);
  const { open, closing, toggle } = useLedgerFold(time);
  // the first screen of rows comes with the page; the rest once the cut is under way, a batch a frame
  const past = useAfterCut();
  const [limit, setLimit] = useState(FIRST);

  const totalSets = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.filter((x) => x.done).length, 0), 0);
  const totalVol = sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + volume(e), 0), 0);
  const totals = [
    { label: 'Sessions', unit: '', value: sessions.length, decimals: 0, suffix: '' },
    { label: 'Sets', unit: '', ...figure(totalSets) },
    { label: 'Volume', unit: 'lb', ...figure(totalVol) },
  ];

  // newest first, grouped by program week (a week runs from Day 1's weekday)
  const groups = useMemo(() => {
    const list = [...sessions].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.startedAt - a.startedAt));
    const out: Group[] = [];
    for (const s of list) {
      const idx = Math.floor(diffDays(s.date, start) / 7);
      let g = out[out.length - 1];
      if (!g || g.idx !== idx) { g = { idx, from: addDays(start, idx * 7), to: addDays(start, idx * 7 + 6), sessions: [] }; out.push(g); }
      g.sessions.push(s);
    }
    return out;
  }, [sessions, start]);
  const visible = groups.slice(0, shown);
  const hidden = groups.length - visible.length;

  // what is drawn now, and the height the rest will take
  const total = visible.reduce((a, g) => a + g.sessions.length, 0);
  let room = past ? limit : FIRST;
  const drawn = visible.map((g) => { const n = Math.max(0, Math.min(g.sessions.length, room)); room -= n; return n; });
  const laterRows = visible.reduce((a, g, i) => a + g.sessions.length - drawn[i], 0);
  const laterHeads = drawn.filter((n, i) => n === 0 && visible[i].sessions.length > 0).length;
  const later = laterRows * ROW_H + laterHeads * HEAD_H + END_H;
  const complete = past && laterRows === 0;
  useEffect(() => {
    if (!past || limit >= total) return;
    const id = requestAnimationFrame(() => startTransition(() => setLimit((n) => n + BATCH)));
    return () => cancelAnimationFrame(id);
  }, [past, limit, total]);

  useTimelineReveal(time, `${shown}:${groups.length}:${past}:${Math.min(limit, total)}`);

  // "Show earlier": the weeks it brings in are announced by focus landing on the first of them
  const firstNew = useRef<number | null>(null);
  useEffect(() => {
    const i = firstNew.current;
    if (i == null) return;
    firstNew.current = null;
    time.current?.querySelector<HTMLElement>(`[data-week="${i}"]`)?.focus({ preventScroll: true });
  }, [shown]);

  const earliest = sessions.reduce((d, s) => (s.date < d ? s.date : d), start);
  const empty = sessions.length === 0;
  const nowWeek = Math.max(1, Math.min(META.weeks, programDay(today()).week));

  return (
    <div className="hx-page">
      <PageHeader title="History" />
      <div className="mx-auto max-w-5xl">
        <section className="gutter" aria-label="All time">
          <StatGroup className="hx-totals">
            {totals.map((x, i) => (
              <Stat key={x.label} className="hx-total" label={x.label} unit={x.unit || undefined}
                value={<ExecNum value={x.value} decimals={x.decimals} suffix={x.suffix} id={`history:${x.label}`} delay={beat(i)} />} />
            ))}
          </StatGroup>
        </section>

        {empty ? (
          <div className="hx-time" data-empty="">
            {/* the real page with the data missing: this week's head, one hollow node on the rail, one line, one action */}
            <h2 className="hx-week-head t-label">
              <span><b>Week {nowWeek}</b><span>{rangeOf(start, nowWeek - 1)}</span></span>
            </h2>
            <div className="hx-none">
              <span className="hx-node" aria-hidden="true" />
              <p className="hx-none-line t-body"><b>No sessions yet.</b> The first one lands here.</p>
              <Button variant="secondary" onClick={() => navigate('/')}>Go to Today</Button>
            </div>
          </div>
        ) : (
          <div className="hx-time" ref={time}>
            <ol>
              {visible.map((g, gi) => drawn[gi] > 0 && (
                <li key={g.idx} className="hx-week">
                  <h2 className="hx-week-head t-label" data-flip="" data-reveal={`w${g.idx}`} data-week={g.idx} tabIndex={-1}>
                    <span><b>{g.idx >= 0 ? `Week ${g.idx + 1}` : 'Before day one'}</b><span>{fmtShort(g.from)} to {fmtShort(g.to)}</span></span>
                    <span>{g.sessions.length} {g.sessions.length === 1 ? 'session' : 'sessions'}</span>
                  </h2>
                  <ol>
                    {g.sessions.slice(0, drawn[gi]).map((s) => (
                      <Row key={s.id} s={s} sessions={sessions} open={open === s.id} closing={closing === s.id} onToggle={toggle} />
                    ))}
                  </ol>
                </li>
              ))}
            </ol>
            {!complete ? (
              // the rest of the rows hold their place until they are drawn
              <div className="hx-later" style={{ height: later }} aria-hidden="true" />
            ) : hidden > 0 ? (
              <button type="button" className="hx-more press-row" data-flip="" onClick={() => {
                // the first batch of the weeks it brings in comes with the tap, the rest a frame at a time
                firstNew.current = groups[shown]?.idx ?? null;
                setShown(shown + WEEKS); setLimit(total + BATCH);
              }}>
                <span className="hx-node" aria-hidden="true" />
                <span className="hx-more-label">Show earlier</span>
                <span className="t-data-s">{hidden} {hidden === 1 ? 'week' : 'weeks'}</span>
              </button>
            ) : (
              <p className="hx-end" data-flip="">
                <span className="hx-node" aria-hidden="true" />
                <span className="t-data-s">{diffDays(earliest, start) >= 0 ? `Day one, ${fmtShort(start)}` : `First entry, ${fmtShort(earliest)}`}</span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/** One session on the rail, and its ledger when open. Its figures are worked out here, once per session. */
function Row({ s, sessions, open, closing, onToggle }: { s: SessionLog; sessions: SessionLog[]; open: boolean; closing: boolean; onToggle: (id: string) => void }) {
  const e = useMemo(() => entryOf(sessions, s), [sessions, s]);
  const { plan, sets, vol, mins, prs } = e;
  const fold = useId();
  const records = prs.length;
  const done = s.exercises.filter((x) => x.sets.some((y) => y.done));
  const day = `${fmtWeekday(s.date)} ${Number(s.date.slice(8))}`;
  return (
    <li className="hx-item" data-flip="" data-reveal={s.id}>
      <button type="button" className="hx-row press-row" aria-expanded={open} aria-controls={open || closing ? fold : undefined} onClick={() => onToggle(s.id)}
        aria-label={`${plan.title}, ${fmtWeekday(s.date, true)} ${fmtShort(s.date)}${sets ? `, ${sets} ${sets === 1 ? 'set' : 'sets'}, ${fmtVolume(vol)} pounds` : ''}${mins ? `, ${mins} minutes` : ''}${records ? `, ${records} ${records === 1 ? 'record' : 'records'}` : ''}`}>
        <span className="hx-node" data-record={records ? '' : undefined} aria-hidden="true" />
        <Icon name={glyphFor(s, e)} size={24} className="hx-glyph" />
        <span className="hx-what" aria-hidden="true">
          <span className="hx-name t-heading">{plan.title}</span>
          <span className="hx-data t-data-s">
            <span>{day}</span>
            {sets ? <><span>{sets} {sets === 1 ? 'set' : 'sets'}</span><span>{fmtVolume(vol)} lb</span></> : null}
            {mins ? <span>{mins} min</span> : null}
          </span>
        </span>
        <Icon name="chevron-down" size={20} className="hx-chev" />
      </button>
      {(open || closing) && (
        <div className="hx-fold" id={fold} data-state={open ? 'open' : 'closing'}>
          <div className="hx-body">
            <ul className="hx-ledger">
              {done.map((x) => {
                const pr = prs.find((p) => p.exerciseId === x.exerciseId);
                return (
                  <li key={x.exerciseId} className="hx-line">
                    <span className="hx-line-name">
                      {EXERCISES[x.exerciseId]?.short ?? x.exerciseId}
                      {pr && <Icon name="seal" size={16} aria-hidden={false} role="img" aria-label="Record" />}
                    </span>
                    <span className="hx-sets t-data">
                      {x.sets.filter((y) => y.done).map((y, i) => (
                        <span key={i} data-best={pr && pr.set === y ? '' : undefined} data-drop={y.drop ? '' : undefined}>{setText(y)}{y.drop ? ' drop' : ''}</span>
                      ))}
                    </span>
                  </li>
                );
              })}
              {s.cardioDone.map((c) => (
                <li key={c} className="hx-line">
                  <span className="hx-line-name">{cardioName(c)}</span>
                  <span className="t-data">Done</span>
                </li>
              ))}
            </ul>
            <Button variant="quiet" size="sm" className="hx-open" onClick={() => navigate(`/summary/${encodeURIComponent(s.id)}`)}>Open summary</Button>
          </div>
        </div>
      )}
    </li>
  );
}
