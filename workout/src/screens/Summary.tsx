// WORKOUT COMPLETE (DESIGN.md section 8: the session's report: figures roll in, one seal if a record fell).
// Taste board rows 8 and 10 to 14: a calm document on the wall. The date; one line that states the session; the
// record first, as a sentence, when one fell; the lead figure with one comparison, like for like; three totals in one
// ruled row; any further records as a ledger; the week as it stood; next time as target sets; and one bar in the
// slot Log set has: Done, lit, with Share beside it. Every set is in the one form (SetText: figures in the data face,
// units and the × in label style), and the best a record beat is said one way everywhere: "Was 35 lb × 10 on Nov 30."
//
// The first arrival (straight from finishing) is staged once, behind the finish cut: the report stands complete behind
// the edge, and only its figures arrive. The lead figure rolls as the edge passes it (read from the browser's own
// transition, so it starts within a frame of the edge leaving its box, not after the whole cut and the wall's change);
// its comparison comes a beat after it, never before; the three totals follow on the beat (each once the edge has
// passed it too); and the record's seal is pressed on the last beat. Every one of them is placed on the page's clock.
// Any other visit (History, a reload) shows the report at rest. Layout lives in ./moments.css.
//
// Where it leads depends on where it was opened from (decided once, as it opens):
//   the session just finished   Done goes on to Today (a focus screen: no Back). The strip is This week, as it stands.
//   a page of this app          History, a day, Today's done row: a Back control above the date, and the collapsed
//                               bar's. Back and Done both step back to that page, which comes back with its scroll and
//                               what it had open (the router's entry state, useEntryState).
//   cold                        a reload or a link: Back and Done go to History, where every summary lives
// Opened later, the strip is That week, as it ended (or as it stands today, while it still runs), and Next time is
// left out once the same day has been trained again (its targets would be stale).
// What the screen computes from the log (totals, records, streak, recommendations) is what it has always computed.
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { springFrames, startAt } from '../components/Medal';
import { Button, SetText, Sheet } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import type { ExerciseSlot, SessionLog, SetLog } from '../data/types';
import { fmtLong, fmtShort, fmtWeekday } from '../logic/dates';
import { type PR, WEEK_SESSIONS, dayNumber, e1rm, hasWork, sessionPRs, streak } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay, weekDates } from '../logic/schedule';
import { recommendationFor, sessionMinutes, slotHistory } from '../logic/session';
import { vibeOf } from '../logic/storage';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { type RecordWords, type Run, drawRecordCard, drawSummaryCard, recordWords, setRuns, setText, shareOrDownload } from '../lib/summaryCard';
import { today } from '../lib/today';
import { narrate } from '../lib/vibe';
import { haptic } from '../motion/haptics';
import { Odometer } from '../motion/Odometer';
import { afterCut, cutEase, cutRunning, cutSeconds, useOnStage } from '../motion/route';
import { BEAT_STEP, CUT_ANGLE, beat, cssEase, ms, reducedMotion, spring } from '../motion/tokens';
import './moments.css';

/** one beat (100 ms): the comparison a beat after its figure, the totals on the beat, the seal on the last */
const BEAT = BEAT_STEP * 1000;
/** the seal hitting paper: spring.stamp, sampled once (one overshoot under 4%), as the record's certificate presses it */
const PRESS = springFrames(spring.stamp, (x) => ({ transform: `rotate(${(-10 * x).toFixed(2)}deg) scale(${(1 + 0.3 * x).toFixed(4)})` }));
/** a session finished this recently is being arrived at, not revisited */
const FRESH = 20_000;
/** sessions whose arrival has been played (or passed over) since load */
const arrived = new Set<string>();
/** sessions whose arrival sound has been played */
const sounded = new Set<string>();

const css = (v: Record<string, string | number>) => v as CSSProperties;
/** Pounds as the report states them: whole, grouped ("3,643"). The share card says it the same way. */
const lbs = (n: number) => Math.round(n).toLocaleString('en-US');

type Origin = 'session' | 'app' | 'cold';
/** The address this document was loaded at: a summary standing on it was opened cold (a reload, a link), not by a move. */
function loadedAt() {
  try { return (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.name ?? ''; } catch { return ''; }
}
/** Opened by a move inside this app: not where the document was loaded, and the page it came from is one entry back
 *  (the router numbers its history entries from 0). */
function originOf(fresh: boolean): Origin {
  if (fresh) return 'session';
  if (typeof window === 'undefined') return 'cold';
  const loaded = loadedAt(), idx = (history.state as { idx?: unknown } | null)?.idx;
  return (!loaded || location.href !== loaded) && typeof idx === 'number' && idx > 0 ? 'app' : 'cold';
}
// ---- the finish cut's edge (src/motion/route.tsx): a forward cut, `settle` on ease.cut, 12 degrees off vertical, its
// head ahead of its foot. It uncovers the new page to its left, so the last point of a box it uncovers is the box's
// lowest right corner.
const TAN = Math.tan((CUT_ANGLE * Math.PI) / 180);
/** The time (0 to 1) at which a cubic curve has come `p` of the way. */
function timeAt(curve: readonly [number, number, number, number], p: number) {
  const at = (s: number, a: number, b: number) => 3 * (1 - s) * (1 - s) * s * a + 3 * (1 - s) * s * s * b + s * s * s;
  let lo = 0, hi = 1;
  for (let i = 0; i < 32; i++) { const m = (lo + hi) / 2; if (at(m, curve[1], curve[3]) < p) lo = m; else hi = m; }
  return at((lo + hi) / 2, curve[0], curve[2]);
}
/** How long after the cut starts its edge has passed the whole of `r` (ms), for a cut across `page`. */
function edgePasses(r: DOMRect, page: DOMRect, span: number) {
  const D = innerHeight * TAN, x0 = Math.max(0, page.left), w = Math.max(1, Math.min(innerWidth, page.right) - x0);
  const p = (r.right + r.bottom * TAN - x0 - D) / w;
  return p <= 0 ? 0 : p >= 1 ? span : timeAt(cutEase('summary'), p) * span;
}
/** When the running cut's edge started to move (page time), read from the browser's own transition once it is being
 *  drawn; null before that, and where the browser does not draw the cut itself. */
function cutStarted(): number | null {
  if (typeof document === 'undefined' || typeof document.getAnimations !== 'function') return null;
  let at: number | null = null;
  for (const a of document.getAnimations()) {
    const pe = (a.effect as KeyframeEffect | null)?.pseudoElement;
    if (pe && pe.startsWith('::view-transition') && a.startTime != null) at = at == null ? Number(a.startTime) : Math.min(at, Number(a.startTime));
  }
  return at;
}

/** A line's runs: its figures in the data face (as SetText sets them), the rest in the line's own label style. */
const Runs = ({ runs }: { runs: Run[] }) => <>{runs.map((r, i) => <span key={i} className={r.fig ? 'set-fig' : undefined}>{r.t}</span>)}</>;
type Set2 = { weight: number; reps: number };
/** A set in the one form: figures in the data face, units and the × in label style. */
const SetOf = ({ set }: { set: Set2 }) => <SetText weight={set.weight || null} reps={set.reps} />;

type Saving = '' | 'busy' | 'shared' | 'downloaded';
type DayState = 'done' | 'moved' | 'planned' | 'rest';

/** A record leads when it is the bigger news: more weight than ever, then the best estimate, then more reps. */
const RANK: Record<RecordWords['type'], number> = { heaviest: 0, strongest: 1, reps: 2 };

/** A session moved iron when any set was logged. */
const lifted = (x: SessionLog) => x.exercises.some((e) => e.sets.some((y) => y.done));

/**
 * Like for like: the pounds of the sets both sessions completed, set for set (the first n sets of each lift, where
 * n is the fewer of the two). `whole` is true when the two sessions completed exactly the same sets, so their
 * totals compare as they stand.
 */
function sameSets(now: SessionLog, then: SessionLog) {
  const done = (x: SessionLog, id: string) => x.exercises.find((e) => e.exerciseId === id)?.sets.filter((y) => y.done) ?? [];
  const ids = new Set([...now.exercises, ...then.exercises].filter((e) => e.sets.some((y) => y.done)).map((e) => e.exerciseId));
  let a = 0, b = 0, sets = 0, whole = true;
  for (const id of ids) {
    const mine = done(now, id), theirs = done(then, id);
    const n = Math.min(mine.length, theirs.length);
    if (n !== mine.length || n !== theirs.length) whole = false;
    for (let i = 0; i < n; i++) { a += mine[i].weight * mine[i].reps; b += theirs[i].weight * theirs[i].reps; sets++; }
  }
  return { now: a, then: b, sets, whole };
}

/**
 * The program week of `date` as it stood at the end of `through` (that day, straight from the session; the last day of
 * the week, or today while the week still runs, when opened later). A day with iron logged is a tick; a walk or a
 * ride alone is a hollow ring; the days after `through` show only their plan. The count is the program's lifting
 * sessions done by then (the definition History and the weekly report use).
 */
export function weekAsOf(sessions: SessionLog[], date: string, through = date) {
  const keys = new Set<string>();
  const days = weekDates(date).map((d) => {
    const on = d <= through ? sessions.filter((x) => x.date === d && hasWork(x)) : [];
    for (const x of on) if (lifted(x)) keys.add(x.dayKey);
    const state: DayState = on.some(lifted) ? 'done' : on.length ? 'moved' : programDay(d).plan.kind === 'rest' ? 'rest' : 'planned';
    return { d, state };
  });
  return { days, done: WEEK_SESSIONS.filter((x) => keys.has(x.key)).length, planned: WEEK_SESSIONS.length };
}

/**
 * Next time for one lift, as a target set (30 lb × 11), from its recommendation, with the set it builds on when that
 * says something the target does not (Last 30 lb × 10), or the change of lever when the load is capped.
 */
function nextTarget(sl: ExerciseSlot): { target: Set2; last: Set2 | null; note: string } {
  const rec = recommendationFor(sl);
  const [lo, hi] = sl.reps;
  const prev: SetLog[] = slotHistory(sl)[0]?.log.sets.filter((x) => x.done && !x.drop) ?? [];
  const set = (weight: number, reps: number) => ({ weight, reps });
  if (rec.kind === 'hold' && prev.length) {
    // the sets at the load it holds (a lighter warm-up set says nothing about it)
    const atLoad = prev.filter((x) => x.weight === rec.weight);
    const sets = atLoad.length ? atLoad : prev;
    // some sets fell short: the target is the bottom of the range on every set, at the same load
    const low = sets.reduce((a, x) => (x.reps < a.reps ? x : a));
    if (low.reps < lo) return { target: set(rec.weight, lo), last: low, note: '' };
    // one more rep on the first set that has room, which is what the session will ask for first
    const base = sets.find((x) => x.reps < hi) ?? sets[0];
    return { target: set(rec.weight, Math.min(hi, base.reps + 1)), last: base.reps < hi ? base : null, note: '' };
  }
  if (rec.kind === 'increase' && prev.length) {
    const top = prev.reduce((a, x) => (x.weight > a.weight || (x.weight === a.weight && x.reps > a.reps) ? x : a));
    return { target: set(rec.weight, lo), last: top, note: '' };
  }
  if (rec.kind === 'advance' || rec.kind === 'variation') return { target: set(rec.weight, rec.prefill[0]?.reps ?? lo), last: null, note: rec.headline };
  return { target: set(rec.weight, lo), last: null, note: '' };
}

export default function Summary({ id }: { id: string }) {
  const sessions = useStore((s) => s.sessions);
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const s = sessions.find((x) => x.id === id);

  // decided once: straight from the session, and not seen before
  const [fresh] = useState(() => !!s?.finishedAt && Math.abs(Date.now() - s.finishedAt) < FRESH && !arrived.has(id));
  // and where it was opened from: what Back and Done lead to
  const [origin] = useState(() => originOf(fresh));
  const leave = () => {
    if (origin === 'app') history.back();
    else navigate(origin === 'session' ? '/' : '/history');
  };
  const back = (e: React.MouseEvent) => { e.preventDefault(); leave(); };
  // the arrival plays on stage only: a page prepared ahead of its cut waits, then arrives as the edge passes
  const on = useOnStage();
  const arrive = fresh && on;
  useEffect(() => {
    if (!fresh) { arrived.add(id); return; }
    if (!on) return;
    // one sound, one surge of the lamp, as the cut lands
    const t = window.setTimeout(() => {
      if (sounded.has(id)) return;
      sounded.add(id);
      sound('session-complete');
      haptic('success');
      ambient.pulse('surge');
      if (cold) narrate('done', { gap: 0, when: 0.5 });
    }, ms.settle);
    return () => { clearTimeout(t); arrived.add(id); };
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  // The arrival (see the head of this file). The figures' rolls are made by their Odometers, which hold them under a
  // cut until it is over; they are started here instead, as the edge passes each figure, on the page's clock. The
  // comparison and the seal are made here, held at their first frame until then. Without a cut, they all simply run.
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!arrive || !el || reducedMotion()) return;
    const weight = cssEase('weight');
    const hero = el.querySelector<HTMLElement>('.sum-lead-fig'), line = el.querySelector<HTMLElement>('.sum-lead-line'), seal = el.querySelector<HTMLElement>('.sum-seal');
    const totals = [...el.querySelectorAll<HTMLElement>('.sum-total > dd')];
    const rolls = (box: Element | null) => (box && typeof box.getAnimations === 'function' ? box.getAnimations({ subtree: true }) : []);
    // what of a figure's row is drawn (its digits and its unit): the edge has passed it when it has passed all of them
    const inked = (row: Element | null): DOMRect | null => {
      if (!row) return null;
      const rs = [...row.children].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 0);
      if (!rs.length) return row.getBoundingClientRect();
      const l = Math.min(...rs.map((r) => r.left)), t = Math.min(...rs.map((r) => r.top)), r = Math.max(...rs.map((x) => x.right)), b = Math.max(...rs.map((x) => x.bottom));
      return new DOMRect(l, t, r - l, b - t);
    };
    // the comparison, a beat after its figure; the seal, on the last beat
    const said = line?.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: ms.base, delay: BEAT, easing: weight, fill: 'both' });
    const pressed = seal ? [
      seal.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms.instant, delay: beat(3) * 1000, easing: 'linear', fill: 'both' }),
      seal.animate(PRESS.frames, { duration: PRESS.duration, delay: beat(3) * 1000, easing: 'linear', fill: 'both' }),
    ] : [];
    const made = [...(said ? [said] : []), ...pressed];
    if (!cutRunning()) return () => { for (const a of made) a.cancel(); };
    for (const a of made) a.pause();
    // each figure with what arrives with it, and the beat it is set to (built into its animations)
    const groups = [
      { box: hero, anims: [...rolls(hero), ...(said ? [said] : [])], lead: 0 },
      ...totals.map((t, i) => ({ box: t, anims: rolls(t), lead: beat(i + 1) * 1000 })),
      { box: seal, anims: pressed, lead: beat(3) * 1000 },
    ];
    let done = false, raf = 0, frames = 0;
    // `start`: when the edge started to move (page time); null once the cut is over or cannot be read
    const place = (start: number | null) => {
      if (done) return;
      done = true;
      const now = performance.now(), span = cutSeconds('summary') * 1000;
      const page = (document.querySelector('[data-shell]') ?? document.querySelector('[data-route-stage]'))?.getBoundingClientRect();
      const passes = (b: Element | null) => { const r = inked(b); return start == null || !r || !page ? now : start + edgePasses(r, page, span); };
      // the lead figure as the edge leaves it, never in the past; the rest on their beats from it, and never before the
      // edge has passed them too
      const t0 = Math.max(now, passes(hero));
      for (const g of groups) {
        const at = Math.max(t0, passes(g.box) - g.lead);
        for (const a of g.anims) if (a.playState === 'paused') startAt(a, at);
      }
    };
    const look = () => {
      if (done) return;
      const s0 = cutStarted();
      if (s0 != null) place(s0);
      else if (!cutRunning() || ++frames > 90) place(null);
      else raf = requestAnimationFrame(look);
    };
    raf = requestAnimationFrame(look);
    // where the edge cannot be read, the figures go as the cut ends (the Odometers' own hold), and so does the rest
    const stop = afterCut(() => place(null));
    return () => { done = true; cancelAnimationFrame(raf); stop(); for (const a of made) a.cancel(); };
  }, [arrive]);

  const [saving, setSaving] = useState<Saving>('');
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (saving !== 'shared' && saving !== 'downloaded') return;
    const t = window.setTimeout(() => setSaving(''), 4000);
    return () => clearTimeout(t);
  }, [saving]);

  const data = useMemo(() => {
    if (!s) return null;
    const plan = dayForSession(s);
    const done = s.exercises.flatMap((e) => e.sets.filter((x) => x.done));
    const sets = done.length;
    const reps = done.reduce((a, x) => a + x.reps, 0);
    const vol = s.exercises.reduce((a, e) => a + volume(e), 0);
    const mins = sessionMinutes(s);
    const prs = sessionPRs(sessions, s);
    const st = streak(sessions, s.date);
    // next time, unless the same day has been trained again since: its targets have moved on
    const again = sessions.some((x) => x.dayKey === s.dayKey && x.id !== s.id && x.startedAt > s.startedAt && hasWork(x));
    const next = again ? [] : plan.slots.filter((sl) => s.exercises.find((e) => e.exerciseId === sl.exerciseId)?.sets.some((x) => x.done))
      .map((sl) => ({ id: sl.exerciseId, name: EXERCISES[sl.exerciseId].short, ...nextTarget(sl) }));
    // the same session, the time before: the one comparison the lead figure makes
    const last = sessions.filter((x) => x.dayKey === s.dayKey && x.id !== s.id && x.startedAt < s.startedAt && hasWork(x)).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
    const lastVol = last ? last.exercises.reduce((a, e) => a + volume(e), 0) : null;
    const lastMins = last ? sessionMinutes(last) : null;
    // the week as it stood: that day, straight from the session; as it ended (or stands today) when opened later
    const through = origin === 'session' ? s.date : today();
    const week = weekAsOf(sessions, s.date, through);
    const cardio = plan.cardio.filter((c) => s.cardioDone.includes(c.id));
    // the best set of each lift, for the share card when no record fell
    const lifts = s.exercises.map((e) => ({ e, best: [...e.sets].filter((x) => x.done && !x.drop).sort((a, b) => e1rm(b) - e1rm(a))[0] }))
      .filter((x) => x.best).map((x) => ({ name: EXERCISES[x.e.exerciseId].name, value: setText(x.best), runs: setRuns(x.best) }));
    return { plan, sets, reps, vol, mins, prs, st, next, last, lastVol, lastMins, week, through, cardio, lifts };
  }, [s, sessions, origin]);

  if (!s || !data) {
    return (
      <div className="sum-none gutter">
        <p className="t-label">Not found</p>
        <h1 className="t-display-2 mt-3">No such session.</h1>
        <p className="t-body mt-3 text-concrete">It may have been removed. Your other sessions are in History.</p>
        <Button className="mt-8" size="lg" onClick={() => navigate('/history')}>Open History</Button>
      </div>
    );
  }
  const { plan, sets, reps, vol, mins, prs, st, next, last, lastVol, lastMins, week, through, cardio, lifts } = data;
  const dayLine = dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session';
  const words = prs.map((p) => recordWords(p, sessions, s.id));
  // the record that leads, first under the title; any others stay in the ledger
  const order = prs.map((_, i) => i).sort((a, b) => RANK[words[a].type] - RANK[words[b].type] || a - b);
  const top = order.length ? words[order[0]] : null;
  const more = order.slice(1);

  // the lead: what was lifted; a session without load leads with its time
  const lead = vol > 0 ? { value: vol, unit: 'lb lifted' } : mins != null ? { value: mins, unit: 'min' } : null;
  // like for like: when both sessions did the same sets their totals compare; otherwise only the sets both completed
  // do, set for set, and the line says so. A partial session is never measured against a complete one.
  let compare: { per: boolean; amount: number; text: string } | null = null;
  if (vol > 0 && last && lastVol) {
    const same = sameSets(s, last);
    if (same.whole) compare = { per: false, amount: vol - lastVol, text: `${lbs(Math.abs(vol - lastVol))} lb` };
    else if (same.sets > 0 && same.then > 0) compare = { per: true, amount: same.now - same.then, text: `${lbs(Math.abs(same.now - same.then))} lb` };
  } else if (vol === 0 && mins != null && lastMins != null) {
    compare = { per: false, amount: mins - lastMins, text: `${Math.abs(mins - lastMins)} min` };
  }
  const rose = vol > 0 ? 'more' : 'longer', fell = vol > 0 ? 'less' : 'shorter';
  const leadChars = lead ? lbs(lead.value).length : 0;
  const fit = leadChars <= 5 ? 1 : leadChars === 6 ? 0.88 : leadChars === 7 ? 0.76 : 0.64;
  // three totals at most, and never one that is zero
  const totals = [
    vol > 0 && mins != null ? { l: 'Time', v: mins, u: 'min' } : null,
    sets > 0 ? { l: 'Sets', v: sets, u: '' } : null,
    reps > 0 ? { l: 'Reps', v: reps, u: '' } : null,
  ].filter((x): x is { l: string; v: number; u: string } => !!x);

  const file = (tail: string) => `tempo-${s.date}-${tail}.png`;
  const shareSession = async () => {
    setPicking(false); setSaving('busy');
    try {
      // the card says what the report says: the lead figure in the same words, then the same three totals
      const blob = await drawSummaryCard({
        title: plan.title, date: fmtLong(s.date), dayLine,
        lead: lead ? { value: lbs(lead.value), unit: lead.unit } : undefined,
        stats: totals.map((x) => ({ label: x.l, value: lbs(x.v), unit: x.u })),
        prs: prs.map((p) => `${EXERCISES[p.exerciseId].short} ${setText(p.set)}`),
        // the best each record beat, said as the certificate says it
        records: order.map((i) => ({ name: words[i].name, type: words[i].label, value: words[i].value, change: words[i].was, runs: setRuns(words[i].set), changeRuns: words[i].wasRuns })),
        lifts: lifts.length ? lifts : cardio.map((c) => ({ name: c.name, value: `${c.minutes} min`, runs: [{ t: String(c.minutes), fig: true }, { t: ' min' }] })),
        liftsTitle: lifts.length ? undefined : 'Cardio',
        streak: st.current,
      });
      setSaving(await shareOrDownload(blob, file(plan.key)));
    } catch { setSaving(''); }
  };
  const shareRecord = async (p: PR, w: RecordWords) => {
    setPicking(false); setSaving('busy');
    try {
      const blob = await drawRecordCard({ medal: w.medal, figure: w.figure, name: w.name, sentence: w.sentence, set: p.set, proof: w.proof, proofRuns: w.proofRuns, date: fmtLong(s.date), dayLine });
      setSaving(await shareOrDownload(blob, file(`${p.exerciseId}-record`)));
    } catch { setSaving(''); }
  };

  return (
    <div ref={root} className="sum" data-arrive={arrive ? '' : undefined}>
      {/* opened from a page: the collapsed bar every pushed page has, with its Back */}
      {origin !== 'session' && (
        <div className="page-bar has-back" data-page-bar>
          <div className="page-bar-back" aria-hidden="true" />
          <div className="page-bar-row gutter mx-auto max-w-5xl">
            <a href="#/history" onClick={back} className="press page-bar-btn" aria-label="Back"><Icon name="chevron-left" size={20} weight="bold" /></a>
            <p className="page-bar-title" aria-hidden="true">{plan.title}, done.</p>
          </div>
        </div>
      )}
      <div className={`sum-page gutter${origin === 'session' ? '' : ' has-back'}`}>
        {origin !== 'session' && (
          <a href="#/history" onClick={back} className="press sum-back -ml-2.5 inline-flex h-11 items-center gap-1 rounded-s pl-1.5 pr-3 text-[16px] font-medium text-bone">
            <Icon name="chevron-left" size={20} weight="bold" /> Back
          </a>
        )}
        <p className="sum-dateline t-label"><span>{fmtLong(s.date)}</span><span>{dayLine}</span></p>
        <h1 className={`t-display-2 sum-title ${fresh ? 'title-in' : ''}`}><span>{plan.title}, done.</span></h1>

        {/* a record fell: it leads, as a sentence, under its seal */}
        {top && (
          <section className="sum-rec" aria-label="Record">
            <span className="sum-seal"><Icon name="seal" size={28} weight="fill" /></span>
            <p className="sum-rec-text">
              <span className="sum-rec-line">{top.head}: {top.type === 'reps' ? <span className="set-fig">{top.set.reps}</span> : <SetOf set={top.set} />}.</span>
              <span className="t-label sum-rec-proof"><Runs runs={top.proofRuns} /></span>
            </p>
          </section>
        )}

        {lead && (
          <section className={`sum-lead${top ? ' is-after' : ''}`} aria-label={`${lead.value.toLocaleString('en-US')} ${lead.unit}`}>
            <p className="sum-lead-fig" style={css({ '--fit': fit })}>
              <Odometer className="t-numeral-1" value={lead.value} id={`sum:${id}:lead`} animateOnMount={fresh} speed="arrive" />
              <span className="sum-lead-unit t-label">{lead.unit}</span>
            </p>
            {(compare || (vol === 0 && cardio.length > 0)) && (
              <p className="sum-lead-line">
                {vol === 0 && cardio.length > 0 && <>{cardio.map((c) => c.name).join(', ')}. </>}
                {compare && (compare.per ? 'Set for set, ' : '')}
                {compare && (compare.amount === 0
                  ? (compare.per ? 'level with last time.' : 'Level with last time.')
                  : <><b data-up={compare.amount > 0 ? '' : undefined}>{compare.text} {compare.amount > 0 ? rose : fell}</b> than last time.</>)}
              </p>
            )}
          </section>
        )}

        {totals.length > 0 && (
          <dl className="sum-totals" style={css({ '--n': totals.length })}>
            {totals.map((x, i) => (
              <div key={x.l} className="sum-total">
                <dt className="t-label">{x.l}</dt>
                <dd>
                  <Odometer className="t-numeral-3" value={x.v} id={`sum:${id}:${x.l}`} animateOnMount={fresh} speed="arrive" delay={beat(i + 1)} />
                  {x.u && <span className="t-label">{x.u}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* further records: a ledger */}
        {more.length > 0 && (
          <section className="sum-sec" aria-labelledby="sum-records">
            <h2 id="sum-records" className="t-heading">More records</h2>
            <ul className="sum-ledger">
              {more.map((i) => (
                <li key={prs[i].exerciseId} className="sum-row">
                  <span className="sum-row-left"><span className="sum-row-name">{EXERCISES[prs[i].exerciseId].name}</span><span className="t-label">{words[i].label}</span></span>
                  <span className="sum-row-right"><span className="sum-row-set"><SetOf set={words[i].set} /></span><span className="t-label"><Runs runs={words[i].wasRuns} /></span></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="sum-sec" aria-labelledby="sum-week">
          <div className="sum-sec-head">
            <h2 id="sum-week" className="t-heading">{origin === 'session' ? 'This week' : 'That week'}</h2>
            <p className="t-data"><b>{week.done}</b> of {week.planned} sessions</p>
          </div>
          <ol className="sum-wk" aria-label={week.days.map(({ d, state }) => `${fmtWeekday(d, true)} ${state === 'done' ? 'lifted' : state === 'moved' ? 'cardio' : d > through ? 'ahead' : state === 'planned' ? 'not done' : 'rest'}`).join('; ')}>
            {week.days.map(({ d, state }) => (
              <li key={d} className="sum-wk-day" aria-hidden="true">
                <span className="sum-wk-cell" data-state={state} data-day={d === s.date ? '' : undefined}>
                  {state === 'done' && <Icon name="check" size={16} weight="bold" />}
                </span>
                <span className="sum-wk-letter t-data-s" data-day={d === s.date ? '' : undefined}>{fmtWeekday(d).slice(0, 1)}</span>
              </li>
            ))}
          </ol>
          {st.current > 1 && <p className="t-body-2 sum-note">{st.current} days in a row.</p>}
        </section>

        {next.length > 0 && (
          <section className="sum-sec" aria-labelledby="sum-next">
            <h2 id="sum-next" className="t-heading">Next time</h2>
            <ul className="sum-ledger">
              {next.map((n) => (
                <li key={n.id} className="sum-row">
                  <span className="sum-row-left"><span className="sum-row-name">{n.name}</span></span>
                  <span className="sum-row-right">
                    <span className="sum-row-set"><SetOf set={n.target} /></span>
                    {n.last ? <span className="t-label">Last <SetOf set={n.last} /></span> : n.note && <span className="t-label">{n.note}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {plan.cardio.length > 0 && !s.cardioDone.length && <p className="t-body-2 sum-note">Still to do: {plan.cardio[0].name.toLowerCase()}.</p>}
      </div>

      {/* one slot: Done is the lit action; Share is beside it. It holds still while the report scrolls. */}
      <div className="sum-bar">
        <div className="gutter">
          <div className="sum-bar-in">
            {(saving === 'shared' || saving === 'downloaded') && <p className="t-label sum-said" role="status">{saving === 'shared' ? 'Card shared.' : 'Card saved to your downloads.'}</p>}
            <Button variant="secondary" size="lg" icon="share" className="sum-bar-side" disabled={saving === 'busy'} aria-haspopup={prs.length ? 'dialog' : undefined}
              onClick={prs.length ? () => setPicking(true) : shareSession}>Share</Button>
            <Button variant="primary" size="lg" breathe onClick={leave}>Done</Button>
          </div>
        </div>
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Share a card">
        <div>
          <button type="button" className="control press-row sum-pick" onClick={shareSession}>
            <Icon name="share" size={20} />
            <span className="min-w-0 flex-1"><span className="sum-pick-title">{plan.title}</span><span className="t-label sum-pick-line">The session, {fmtShort(s.date)}</span></span>
          </button>
          {order.map((i) => (
            <button key={prs[i].exerciseId} type="button" className="control press-row sum-pick" onClick={() => shareRecord(prs[i], words[i])}>
              <Icon name="seal" size={20} />
              <span className="min-w-0 flex-1"><span className="sum-pick-title">{EXERCISES[prs[i].exerciseId].short}</span><span className="t-label sum-pick-line">{words[i].label}, <SetOf set={words[i].set} /></span></span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
