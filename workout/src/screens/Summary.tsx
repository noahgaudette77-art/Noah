// WORKOUT COMPLETE (DESIGN.md section 8: the session's report: figures roll in, one seal if a record fell).
// Taste board rows 8 and 10 to 14: a calm document on the wall. The date; one line that states the session; the
// record first, as a sentence, when one fell; the lead figure with one comparison, like for like; three totals in one
// ruled row; any further records as a ledger; the week as it stood that day; next time as target sets; and one bar
// in the slot Log set has: Done, lit, with Share beside it.
//
// The first arrival (straight from finishing) is staged once, behind the finish cut, so the report is never seen
// half-built: the lead figure rolls as the edge passes, the three totals a beat apart, the sections below rise in a
// 40 ms stagger (above the fold only), and the record's seal is pressed as its line arrives, in the same frames.
// Any other visit (History, a reload) shows the report at rest. Layout and timing live in ./moments.css.
//
// Where it leads depends on where it was opened from (decided once, as it opens):
//   the session just finished   Done goes on to Today (a focus screen: no Back)
//   a page of this app          History, a day, Today's done row: a Back control above the date, and the collapsed
//                               bar's. Back and Done both step back to that page, which comes back with its scroll and
//                               what it had open (the router's entry state, useEntryState).
//   cold                        a reload or a link: Back and Done go to History, where every summary lives
// What the screen computes from the log (totals, records, streak, recommendations) is what it has always computed.
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ambient } from '../ambient';
import { Icon } from '../components/Icon';
import { Button, Sheet } from '../components/ui';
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
import { type RecordWords, drawRecordCard, drawSummaryCard, recordWords, setText, shareOrDownload } from '../lib/summaryCard';
import { narrate } from '../lib/vibe';
import { haptic } from '../motion/haptics';
import { Odometer } from '../motion/Odometer';
import { useOnStage } from '../motion/route';
import { beat, ms, stagger } from '../motion/tokens';
import './moments.css';

/** the lead figure rolls as the edge passes it (a beat into the cut); the totals follow a beat apart, the seal last */
const LEAD = beat(1);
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
/** where a block of the report sits in the arrival's stagger */
const at = (i: number) => css({ '--at': `${Math.round(stagger(i) * 1000)}ms` });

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
 * The program week of `date` as it stood at the end of that day. A day with iron logged is a tick; a walk or a ride
 * alone is a hollow ring; the days after it show only their plan. The count is the program's lifting sessions done
 * by then (the definition History and the weekly report use).
 */
function weekAsOf(sessions: SessionLog[], date: string) {
  const keys = new Set<string>();
  const days = weekDates(date).map((d) => {
    const on = d <= date ? sessions.filter((x) => x.date === d && hasWork(x)) : [];
    for (const x of on) if (lifted(x)) keys.add(x.dayKey);
    const state: DayState = on.some(lifted) ? 'done' : on.length ? 'moved' : programDay(d).plan.kind === 'rest' ? 'rest' : 'planned';
    return { d, state };
  });
  return { days, done: WEEK_SESSIONS.filter((x) => keys.has(x.key)).length, planned: WEEK_SESSIONS.length };
}

/**
 * Next time for one lift, as a target set ("30 lb × 11"), from its recommendation, with the set it builds on when
 * that says something the target does not ("Last 30 lb × 10"), or the change of lever when the load is capped.
 */
function nextTarget(sl: ExerciseSlot): { target: string; note: string } {
  const rec = recommendationFor(sl);
  const [lo, hi] = sl.reps;
  const prev: SetLog[] = slotHistory(sl)[0]?.log.sets.filter((x) => x.done && !x.drop) ?? [];
  const set = (weight: number, reps: number) => setText({ weight, reps });
  if (rec.kind === 'hold' && prev.length) {
    // the sets at the load it holds (a lighter warm-up set says nothing about it)
    const atLoad = prev.filter((x) => x.weight === rec.weight);
    const sets = atLoad.length ? atLoad : prev;
    // some sets fell short: the target is the bottom of the range on every set, at the same load
    const low = sets.reduce((a, x) => (x.reps < a.reps ? x : a));
    if (low.reps < lo) return { target: set(rec.weight, lo), note: `Last ${setText(low)}` };
    // one more rep on the first set that has room, which is what the session will ask for first
    const base = sets.find((x) => x.reps < hi) ?? sets[0];
    return { target: set(rec.weight, Math.min(hi, base.reps + 1)), note: base.reps < hi ? `Last ${setText(base)}` : '' };
  }
  if (rec.kind === 'increase' && prev.length) {
    const top = prev.reduce((a, x) => (x.weight > a.weight || (x.weight === a.weight && x.reps > a.reps) ? x : a));
    return { target: set(rec.weight, lo), note: `Last ${setText(top)}` };
  }
  if (rec.kind === 'advance' || rec.kind === 'variation') return { target: set(rec.weight, rec.prefill[0]?.reps ?? lo), note: rec.headline };
  return { target: set(rec.weight, lo), note: '' };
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

  // the stagger is for what can be seen: blocks that start below the fold are simply there when scrolled to
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!arrive || !root.current) return;
    const fold = window.innerHeight;
    root.current.querySelectorAll<HTMLElement>('.sum-in').forEach((el) => {
      if (el.getBoundingClientRect().top > fold) el.dataset.still = '';
    });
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
    const next = plan.slots.filter((sl) => s.exercises.find((e) => e.exerciseId === sl.exerciseId)?.sets.some((x) => x.done))
      .map((sl) => ({ id: sl.exerciseId, name: EXERCISES[sl.exerciseId].short, ...nextTarget(sl) }));
    // the same session, the time before: the one comparison the lead figure makes
    const last = sessions.filter((x) => x.dayKey === s.dayKey && x.id !== s.id && x.startedAt < s.startedAt && hasWork(x)).sort((a, b) => b.startedAt - a.startedAt)[0] ?? null;
    const lastVol = last ? last.exercises.reduce((a, e) => a + volume(e), 0) : null;
    const lastMins = last ? sessionMinutes(last) : null;
    const week = weekAsOf(sessions, s.date);
    const cardio = plan.cardio.filter((c) => s.cardioDone.includes(c.id));
    // the best set of each lift, for the share card when no record fell
    const lifts = s.exercises.map((e) => ({ e, best: [...e.sets].filter((x) => x.done && !x.drop).sort((a, b) => e1rm(b) - e1rm(a))[0] }))
      .filter((x) => x.best).map((x) => ({ name: EXERCISES[x.e.exerciseId].name, value: setText(x.best) }));
    return { plan, sets, reps, vol, mins, prs, st, next, last, lastVol, lastMins, week, cardio, lifts };
  }, [s, sessions]);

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
  const { plan, sets, reps, vol, mins, prs, st, next, last, lastVol, lastMins, week, cardio, lifts } = data;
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
        records: order.map((i) => ({ name: words[i].name, type: words[i].label, value: words[i].value, change: `was ${words[i].previous}` })),
        lifts: lifts.length ? lifts : cardio.map((c) => ({ name: c.name, value: `${c.minutes} min` })),
        liftsTitle: lifts.length ? undefined : 'Cardio',
        streak: st.current,
      });
      setSaving(await shareOrDownload(blob, file(plan.key)));
    } catch { setSaving(''); }
  };
  const shareRecord = async (p: PR, w: RecordWords) => {
    setPicking(false); setSaving('busy');
    try {
      const blob = await drawRecordCard({ medal: w.medal, figure: w.figure, name: w.name, sentence: w.sentence, set: p.set, proof: w.proof, date: fmtLong(s.date), dayLine });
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
          <section className="sum-rec sum-in" style={at(0)} aria-label="Record">
            <span className="sum-seal"><Icon name="seal" size={28} weight="fill" /></span>
            <p className="sum-rec-text"><span className="sum-rec-line">{top.line}</span><span className="t-data-s sum-rec-proof">{top.proof}</span></p>
          </section>
        )}

        {lead && (
          <section className={`sum-lead sum-in${top ? ' is-after' : ''}`} style={at(1)} aria-label={`${lead.value.toLocaleString('en-US')} ${lead.unit}`}>
            <p className="sum-lead-fig" style={css({ '--fit': fit })}>
              <Odometer className="t-numeral-1" value={lead.value} id={`sum:${id}:lead`} animateOnMount={fresh} speed="arrive" delay={LEAD} />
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
          <dl className="sum-totals sum-in" style={css({ '--n': totals.length, ...at(2) })}>
            {totals.map((x, i) => (
              <div key={x.l} className="sum-total">
                <dt className="t-label">{x.l}</dt>
                <dd>
                  <Odometer className="t-numeral-3" value={x.v} id={`sum:${id}:${x.l}`} animateOnMount={fresh} speed="arrive" delay={LEAD + beat(i + 1)} />
                  {x.u && <span className="t-label">{x.u}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* further records: a ledger */}
        {more.length > 0 && (
          <section className="sum-sec sum-in" style={at(3)} aria-labelledby="sum-records">
            <h2 id="sum-records" className="t-heading">More records</h2>
            <ul className="sum-ledger">
              {more.map((i) => (
                <li key={prs[i].exerciseId} className="sum-row">
                  <span className="sum-row-left"><span className="sum-row-name">{EXERCISES[prs[i].exerciseId].name}</span><span className="t-label">{words[i].label}</span></span>
                  <span className="sum-row-right"><span className="t-data">{words[i].value}</span><span className="t-data-s">was {words[i].previous}</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="sum-sec sum-in" style={at(4)} aria-labelledby="sum-week">
          <div className="sum-sec-head">
            <h2 id="sum-week" className="t-heading">This week</h2>
            <p className="t-data"><b>{week.done}</b> of {week.planned} sessions</p>
          </div>
          <ol className="sum-wk" aria-label={week.days.map(({ d, state }) => `${fmtWeekday(d, true)} ${state === 'done' ? 'lifted' : state === 'moved' ? 'cardio' : d > s.date ? 'ahead' : state === 'planned' ? 'not done' : 'rest'}`).join('; ')}>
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
          <section className="sum-sec sum-in" style={at(5)} aria-labelledby="sum-next">
            <h2 id="sum-next" className="t-heading">Next time</h2>
            <ul className="sum-ledger">
              {next.map((n) => (
                <li key={n.id} className="sum-row">
                  <span className="sum-row-left"><span className="sum-row-name">{n.name}</span></span>
                  <span className="sum-row-right"><span className="t-data">{n.target}</span>{n.note && <span className="t-data-s">{n.note}</span>}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {plan.cardio.length > 0 && !s.cardioDone.length && <p className="t-body-2 sum-note sum-in" style={at(6)}>Still to do: {plan.cardio[0].name.toLowerCase()}.</p>}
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
              <span className="min-w-0 flex-1"><span className="sum-pick-title">{EXERCISES[prs[i].exerciseId].short}</span><span className="t-label sum-pick-line">{words[i].label}, {words[i].value}</span></span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
