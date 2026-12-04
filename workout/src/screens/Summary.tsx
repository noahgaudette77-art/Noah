// WORKOUT COMPLETE (DESIGN.md section 8: the session's report: figures roll in, one seal if a record fell).
// Taste board rows 8 and 10 to 14: a calm document on the wall. The date; one line that states the session; the
// lead figure with one comparison; three totals in one ruled row; records as a ledger (only when there are any);
// the week; next time; and one bar in the slot Log set has: Done, lit, with Share beside it.
//
// The first arrival (straight from finishing) is staged once: the session stands alone for a beat, the lead figure
// lands, the totals follow a beat apart, the rest arrives as one group, with one sound and one surge of the lamp.
// Any other visit (History, a reload) shows the report at rest. Layout and timing live in ./moments.css.
// What the screen computes (totals, records, streak, next time) is what it has always computed.
import { type CSSProperties, useEffect, useMemo, useState } from 'react';
import { ambient } from '../ambient';
import { WeekCells } from '../components/GlassWeek';
import { Icon } from '../components/Icon';
import { Medal } from '../components/Medal';
import { Button, Sheet } from '../components/ui';
import { EXERCISES, dayForSession } from '../data/program';
import { fmtLong, fmtShort } from '../logic/dates';
import { type PR, WEEK_SESSIONS, dayNumber, e1rm, hasWork, sessionPRs, streak, weekDone } from '../logic/motivation';
import { volume } from '../logic/progression';
import { recommendationFor, sessionMinutes } from '../logic/session';
import { vibeOf } from '../logic/storage';
import { useStore } from '../logic/store';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { drawRecordCard, drawSummaryCard, recordWords, setText, shareOrDownload } from '../lib/summaryCard';
import { narrate } from '../lib/vibe';
import { haptic } from '../motion/haptics';
import { Odometer, firstReveal } from '../motion/Odometer';
import { beat, duration, ms } from '../motion/tokens';
import './moments.css';

/** the lead figure lands once the title has stood alone for a beat (mirrors --lead-at in moments.css) */
const LEAD_AT = duration.slow + duration.base;
/** a session finished this recently is being arrived at, not revisited */
const FRESH = 20_000;
/** sessions whose arrival has been played (or passed over) since load */
const arrived = new Set<string>();
/** sessions whose arrival sound has been played */
const sounded = new Set<string>();

const css = (v: Record<string, string | number>) => v as CSSProperties;
/** when a block of the report arrives: `j` steps into the group that follows the totals */
const at = (j: number) => css({ '--at': `calc(var(--rest-at) + ${Math.min(j, 6)} * var(--stagger))` });

type Saving = '' | 'busy' | 'shared' | 'downloaded';

export default function Summary({ id }: { id: string }) {
  const sessions = useStore((s) => s.sessions);
  const cold = useStore((s) => vibeOf(s.settings) === 'cold');
  const s = sessions.find((x) => x.id === id);

  // decided once: straight from the session, and not seen before
  const [arrive] = useState(() => !!s?.finishedAt && Math.abs(Date.now() - s.finishedAt) < FRESH && !arrived.has(id));
  useEffect(() => {
    if (!arrive) { arrived.add(id); return; }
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
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // the week's checks are simply there: this page has its own arrival
  firstReveal(`cells:summary:${id}`);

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
      .map((sl) => ({ id: sl.exerciseId, name: EXERCISES[sl.exerciseId].short, rec: recommendationFor(sl) }));
    // the same session, the time before: the one comparison the lead figure makes
    const last = sessions.filter((x) => x.dayKey === s.dayKey && x.id !== s.id && x.startedAt < s.startedAt && hasWork(x)).sort((a, b) => b.startedAt - a.startedAt)[0];
    const lastVol = last ? last.exercises.reduce((a, e) => a + volume(e), 0) : null;
    const lastMins = last ? sessionMinutes(last) : null;
    const weekKeys = weekDone(sessions, s.date);
    const week = { done: WEEK_SESSIONS.filter((x) => weekKeys.has(x.key)).length, planned: WEEK_SESSIONS.length };
    const cardio = plan.cardio.filter((c) => s.cardioDone.includes(c.id));
    // the best set of each lift, for the share card when no record fell
    const lifts = s.exercises.map((e) => ({ e, best: [...e.sets].filter((x) => x.done && !x.drop).sort((a, b) => e1rm(b) - e1rm(a))[0] }))
      .filter((x) => x.best).map((x) => ({ name: EXERCISES[x.e.exerciseId].name, value: setText(x.best) }));
    return { plan, sets, reps, vol, mins, prs, st, next, lastVol, lastMins, week, cardio, lifts };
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
  const { plan, sets, reps, vol, mins, prs, st, next, lastVol, lastMins, week, cardio, lifts } = data;
  const dayLine = dayNumber(s.date) ? `Day ${dayNumber(s.date)} of 365` : 'Practice session';
  const words = prs.map((p) => recordWords(p, sessions, s.id));

  // the lead: what was lifted; a session without load leads with its time
  const lead = vol > 0 ? { value: vol, unit: 'lb lifted', last: lastVol, more: 'more', less: 'less', u: ' lb' }
    : mins != null ? { value: mins, unit: 'min', last: lastMins, more: 'longer', less: 'shorter', u: ' min' } : null;
  const delta = lead && lead.last != null && lead.last > 0 ? lead.value - lead.last : null;
  const leadChars = lead ? lead.value.toLocaleString('en-US').length : 0;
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
      const blob = await drawSummaryCard({
        title: plan.title, date: fmtLong(s.date), dayLine,
        stats: [
          { label: 'Volume', value: vol.toLocaleString('en-US'), unit: 'lb' },
          { label: 'Time', value: mins == null ? '–' : String(mins), unit: mins == null ? '' : 'min' },
          { label: 'Sets', value: String(sets) },
        ].filter((x) => vol > 0 || x.label === 'Time'),
        prs: prs.map((p) => `${EXERCISES[p.exerciseId].short} ${setText(p.set)}`),
        records: words.map((w) => ({ name: w.name, type: w.label, value: w.value, change: `was ${w.previous}` })),
        lifts: lifts.length ? lifts : cardio.map((c) => ({ name: c.name, value: `${c.minutes} min` })),
        liftsTitle: lifts.length ? undefined : 'Cardio',
        streak: st.current,
      });
      setSaving(await shareOrDownload(blob, file(plan.key)));
    } catch { setSaving(''); }
  };
  const shareRecord = async (p: PR, i: number) => {
    setPicking(false); setSaving('busy');
    const w = words[i];
    try {
      const blob = await drawRecordCard({ medal: w.medal, figure: w.figure, sentence: w.sentence, set: p.set, proof: `Previous ${w.previous}.${w.estimate ? ` ${w.estimate}` : ''}`, date: fmtLong(s.date), dayLine });
      setSaving(await shareOrDownload(blob, file(`${p.exerciseId}-record`)));
    } catch { setSaving(''); }
  };

  return (
    <div className="sum" data-arrive={arrive ? '' : undefined}>
      <div className="sum-page gutter">
        <p className="sum-dateline t-label"><span>{fmtLong(s.date)}</span><span>{dayLine}</span></p>
        <h1 className={`t-display-2 sum-title ${arrive ? 'title-in' : ''}`}><span>{plan.title}, done.</span></h1>

        {lead && (
          <section className="sum-lead sum-in" style={css({ '--at': 'var(--lead-at)' })} aria-label={`${lead.value.toLocaleString('en-US')} ${lead.unit}`}>
            <p className="sum-lead-fig" style={css({ '--fit': fit })}>
              <Odometer className="t-numeral-1" value={lead.value} id={`sum:${id}:lead`} animateOnMount={arrive} speed="arrive" delay={LEAD_AT} />
              <span className="sum-lead-unit t-label">{lead.unit}</span>
            </p>
            {(delta != null || (vol === 0 && cardio.length > 0)) && (
              <p className="sum-lead-line">
                {vol === 0 && cardio.length > 0 && <>{cardio.map((c) => c.name).join(', ')}. </>}
                {delta != null && (delta === 0 ? 'Level with last time.' : <><b data-up={delta > 0 ? '' : undefined}>{Math.abs(delta).toLocaleString('en-US')}{lead.u} {delta > 0 ? lead.more : lead.less}</b> than last time.</>)}
              </p>
            )}
          </section>
        )}

        {totals.length > 0 && (
          <dl className="sum-totals sum-in" style={css({ '--n': totals.length, '--at': 'calc(var(--lead-at) + var(--beat))' })}>
            {totals.map((x, i) => (
              <div key={x.l} className="sum-total sum-in" style={css({ '--at': `calc(var(--lead-at) + ${i + 1} * var(--beat))` })}>
                <dt className="t-label">{x.l}</dt>
                <dd>
                  <Odometer className="t-numeral-3" value={x.v} id={`sum:${id}:${x.l}`} animateOnMount={arrive} speed="arrive" delay={LEAD_AT + beat(i + 1)} />
                  {x.u && <span className="t-label">{x.u}</span>}
                </dd>
              </div>
            ))}
          </dl>
        )}

        {/* records: only when a record fell. One seal, then the ledger. */}
        {prs.length > 0 && (
          <section className="sum-sec sum-in" style={at(0)} aria-labelledby="sum-records">
            <div className="sum-rec-head">
              <span className="sum-seal"><Medal kind="seal" figure={prs.length} size={56} /></span>
              <h2 id="sum-records" className="t-heading">{prs.length === 1 ? 'Record' : 'Records'}</h2>
            </div>
            <ul className="sum-ledger">
              {prs.map((p, i) => (
                <li key={p.exerciseId} className="sum-row">
                  <span className="sum-row-left"><span className="sum-row-name">{EXERCISES[p.exerciseId].name}</span><span className="t-label">{words[i].label}</span></span>
                  <span className="sum-row-right"><span className="t-data">{words[i].value}</span><span className="t-data-s">was {words[i].previous}</span></span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="sum-sec sum-in" style={at(1)} aria-labelledby="sum-week">
          <div className="sum-sec-head">
            <h2 id="sum-week" className="t-heading">This week</h2>
            <p className="t-data"><b>{week.done}</b> of {week.planned} sessions</p>
          </div>
          <WeekCells date={s.date} id={`summary:${id}`} className="sum-week" />
          {st.current > 1 && <p className="t-body-2 sum-note">{st.current} days in a row.</p>}
        </section>

        {next.length > 0 && (
          <section className="sum-sec sum-in" style={at(2)} aria-labelledby="sum-next">
            <h2 id="sum-next" className="t-heading">Next time</h2>
            <ul className="sum-ledger">
              {next.map((n) => (
                <li key={n.id} className="sum-row">
                  <span className="sum-row-left"><span className="sum-row-name">{n.name}</span></span>
                  <span className="sum-row-target" data-hold={n.rec.kind === 'hold' ? '' : undefined}>{n.rec.headline}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {plan.cardio.length > 0 && !s.cardioDone.length && <p className="t-body-2 sum-note sum-in" style={at(3)}>Still to do: {plan.cardio[0].name.toLowerCase()}.</p>}
      </div>

      {/* one slot: Done is the lit action; Share is beside it. It holds still while the report scrolls. */}
      <div className="sum-bar">
        <div className="gutter">
          <div className="sum-bar-in">
            {(saving === 'shared' || saving === 'downloaded') && <p className="t-label sum-said" role="status">{saving === 'shared' ? 'Card shared.' : 'Card saved to your downloads.'}</p>}
            <Button variant="secondary" size="lg" icon="share" className="sum-bar-side" disabled={saving === 'busy'} aria-haspopup={prs.length ? 'dialog' : undefined}
              onClick={prs.length ? () => setPicking(true) : shareSession}>Share</Button>
            <Button variant="primary" size="lg" breathe onClick={() => navigate('/')}>Done</Button>
          </div>
        </div>
      </div>

      <Sheet open={picking} onClose={() => setPicking(false)} title="Share a card">
        <div>
          <button type="button" className="control press-row sum-pick" onClick={shareSession}>
            <Icon name="share" size={20} />
            <span className="min-w-0 flex-1"><span className="sum-pick-title">{plan.title}</span><span className="t-label sum-pick-line">The session, {fmtShort(s.date)}</span></span>
          </button>
          {prs.map((p, i) => (
            <button key={p.exerciseId} type="button" className="control press-row sum-pick" onClick={() => shareRecord(p, i)}>
              <Icon name="seal" size={20} />
              <span className="min-w-0 flex-1"><span className="sum-pick-title">{EXERCISES[p.exerciseId].short}</span><span className="t-label sum-pick-line">{words[i].label}, {words[i].value}</span></span>
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}
