// THE WEEKLY REPORT (DESIGN.md sections 3 and 8; taste board rows 18 and 19): a document on bone stock, set in ink,
// read in a full-height sheet one finding per screenful. Each page is the sheet's whole window, so the next finding
// starts at the fold and is never cut by it:
//   1  the answer   one finding, a little above the middle of the page: the week's range just over the figure,
//                   sessions done of planned in Bodoni (pounds lifted when the week held none of the planned sessions),
//                   the blood seal pressed in beside it when a record fell (the seal the record's certificate carries:
//                   no figure in the wax), and one sentence, which carries the count ("and a record fell")
//   2  the week     pounds lifted a day as seven bars, each with its value and unit printed above it; then a ledger
//                   of what moved (volume, records, weight), leaving out anything that is zero or none
//   3  next week    the one thing to do next week, and Share
//
//   <WeekReportLink date="2026-12-13" />    a 64 px row (Week; Today on a week's last days) that opens the report
//                                           in its sheet. Nothing when the week has no logged work.
//   <WeekReport date="2026-12-13" />        the document itself, as the body of that sheet
//   weekReport(sessions, body, habits, d)   the figures
//
// Every number comes from src/logic/motivation.ts (weeklyReview, sessionPRs); nothing is stored.
//
// Opening it (DESIGN.md section 6): the sheet opens on the tap. Its own soot scrim is the dim, coming down with its rise
// on one spring (src/components/Sheet.tsx), and the document rises complete: the first finding is printed with it, the
// seal already pressed (the seal's still and the paper are fetched and decoded while the row stands). The bars are the
// one thing that arrives: they rise once, when their page is first reached, never before the sheet has landed. Less
// motion: no travel; the paper fades up into the dim over `base`, not the sheet's 90 ms dissolve, so the brightest
// surface in the app never comes on in a frame or two.
// Styles: src/screens/week-history.css.
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bars } from '../charts/Bars';
import { CARDIO, EXERCISES, dayForSession } from '../data/program';
import type { BodyEntry, HabitDay, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { type WeeklyReview, WEEK_SESSIONS, hasWork, sessionPRs, weeklyReview } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay, weekDates } from '../logic/schedule';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { cssEase, ms, reducedMotion } from '../motion/tokens';
import { Icon } from './Icon';
import { Medal, preloadMedal } from './Medal';
import { Button, Sheet } from './ui';
import '../screens/week-history.css';

const PAPER = `${import.meta.env.BASE_URL}assets/iron/paper-bone.webp`;
/** the seal on the answer's page, in px */
const SEAL = 104;
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];
const word = (n: number) => (WORDS[n] ?? String(n)).toLowerCase();

/** Minutes a logged session took. A session ticked off without a clock (a walk logged from a rest day) counts its blocks. */
export function minutesOf(s: SessionLog): number {
  const timed = s.finishedAt ? sessionMinutes(s) : null;
  if (timed != null && timed > 1) return timed;
  const blocks = s.cardioDone.reduce((a, c) => a + (CARDIO[c]?.minutes ?? 0), 0);
  if (blocks) return blocks;
  return s.exercises.some((e) => e.sets.some((x) => x.done)) ? estimateDay(dayForSession(s)).totalMin : 0;
}
const volumeOf = (s: SessionLog) => s.exercises.reduce((a, e) => a + volume(e), 0);

export interface WeekReportData {
  /** 1-based program week */
  week: number;
  dates: string[];
  review: WeeklyReview;
  /** records that fell in the week */
  records: number;
  /** one value a day, for the seven bars: pounds lifted, or minutes in a week with no lifting */
  days: number[];
  unit: 'lb' | 'min';
  /** the answer's sentence: the week against the plan (and a record, when one fell) */
  line: string;
  /** the week against the week before, in pounds; empty when there is nothing to compare */
  trend: string;
}

/** The answer's sentence: how the week went against the plan, and a record when one fell. One sentence. */
function verdict(r: WeeklyReview, records: number): string {
  const short = r.sessionsPlanned - r.sessionsDone;
  const head = r.sessionsPlanned === 0 ? '' : short <= 0 ? 'Every session done' : r.sessionsDone === 0 ? 'No planned session logged' : `${WORDS[short] ?? short} session${short === 1 ? '' : 's'} short`;
  const fell = records === 0 ? '' : records === 1 ? 'a record fell' : `${word(records)} records fell`;
  if (!head) return fell ? `${fell.charAt(0).toUpperCase()}${fell.slice(1)}.` : '';
  return fell ? `${head}, and ${fell}.` : `${head}.`;
}
/** The week against the week before, in pounds lifted. */
function trendOf(r: WeeklyReview): string {
  const dv = r.volumeLast > 0 && r.volume > 0 ? Math.round((100 * (r.volume - r.volumeLast)) / r.volumeLast) : null;
  return dv == null ? '' : dv === 0 ? 'Level with the week before.' : `${dv > 0 ? 'Up' : 'Down'} ${Math.abs(dv)}% on the week before.`;
}

/** The headline the data supports best: sessions against the plan; pounds when the week held none of the planned ones. */
const bySessions = (r: WeeklyReview) => r.sessionsPlanned > 0 && (r.sessionsDone > 0 || r.volume === 0);

/** The report for the program week holding `date`, or null when that week has no logged work. */
export function weekReport(sessions: SessionLog[], body: BodyEntry[], habits: Record<string, HabitDay>, date: string): WeekReportData | null {
  const dates = weekDates(date);
  const logged = sessions.filter((s) => dates.includes(s.date) && hasWork(s));
  if (!logged.length) return null;
  // read as the finished week: what was planned and not done counts as missed
  const review = weeklyReview(sessions, body, habits, dates[6]);
  const lifted = dates.map((d) => logged.filter((s) => s.date === d).reduce((a, s) => a + volumeOf(s), 0));
  const unit = lifted.some((v) => v > 0) ? 'lb' : 'min';
  const days = unit === 'lb' ? lifted : dates.map((d) => logged.filter((s) => s.date === d).reduce((a, s) => a + minutesOf(s), 0));
  const records = logged.reduce((n, s) => n + sessionPRs(sessions, s).length, 0);
  return { week: programDay(dates[0]).week, dates, review, days, unit, records, line: verdict(review, records), trend: trendOf(review) };
}

function useWeekReport(date: string | null) {
  const sessions = useStore((s) => s.sessions);
  const body = useStore((s) => s.body);
  const habits = useStore((s) => s.habits);
  return useMemo(() => (date ? weekReport(sessions, body, habits, date) : null), [sessions, body, habits, date]);
}

const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '');
/** a figure stays with its unit when the line breaks */
const bound = (text: string) => text.replace(/(\d) (?=(?:lb|s|g|min|reps?)\b)/g, '$1 ');
/** the focus note as its first sentence (set in Bodoni) and the rest (in the text face) */
const split = (text: string) => { const m = /^(.+?[.?])\s+(?=[A-Z])/.exec(text); return m ? [m[1], text.slice(m[0].length)] : [text, '']; };
/** The advice after a week with sessions missed, as the report says it (DESIGN.md section 9: terse and sure). */
const MISSED = 'Same days next week. If a morning slips, lift that evening.';
/** Next week's one thing: who was missed, or what to change, in Bodoni; then the plan in the text face. */
function nextWeek(r: WeeklyReview): [string, string] {
  const [note, more] = split(bound(r.focus));
  return r.sessionsDone < r.sessionsPlanned && note.startsWith('You missed ') ? [note, MISSED] : [note, more];
}

type Idle = Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
/** `f` once the page has nothing else to do (or in 300 ms where the browser cannot say); returns a cancel */
function whenIdle(f: () => void): () => void {
  const w = window as Idle;
  if (w.requestIdleCallback && w.cancelIdleCallback) { const id = w.requestIdleCallback(f, { timeout: 2000 }); return () => w.cancelIdleCallback!(id); }
  const t = window.setTimeout(f, 300);
  return () => clearTimeout(t);
}
/** the paper, fetched and decoded once (and held), so the report's sheet rises on its stock and not on flat bone */
let paper: HTMLImageElement | null = null;
function preloadPaper() {
  if (paper || typeof Image === 'undefined') return;
  paper = new Image();
  paper.src = PAPER;
  void paper.decode?.().catch(() => { /* the flat bone underneath stands in */ });
}
/** The names a note can hold: every lift in the library and every session of the week, longest first. */
const NAMES = new RegExp(`(${[...new Set([...Object.values(EXERCISES).map((e) => e.name), ...WEEK_SESSIONS.map((d) => d.title)])]
  .sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`);
/** A name is never split across lines: each is one unit (week-history.css, .wr-name), on its own line when the line
 *  it would start cannot hold it, and balanced over two lines of its own only when no line can. */
const keepNames = (text: string): ReactNode[] => text.split(NAMES).map((part, i) => (i % 2 ? <span key={i} className="wr-name">{part}</span> : part));
/** the bars' plot, in px (Bars draws the day labels under it) */
const PLOT = 196;

/** With less motion there is no rise: the paper fades up into the dim over `base`, not the sheet's 90 ms dissolve,
 *  so the brightest surface in the app never comes on in a frame or two. Opacity alone. */
const fadeUp = (panel: HTMLElement | null) => {
  panel?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: ms.base, easing: cssEase('weight'), fill: 'backwards' });
};

/**
 * One row that opens the report: a small blank page of bone stock, the report's name and its one line (the answer:
 * "2 of 4 sessions, 1 record"). 64 px, the height of the rows it sits among. The tap opens the sheet at once: its
 * scrim is the dim. Renders nothing when the week has no report.
 */
export function WeekReportLink({ date, className = '' }: { date: string; className?: string }) {
  const data = useWeekReport(date);
  const [open, setOpen] = useState(false);
  const records = data?.records ?? 0;
  const has = !!data;
  // the document rises complete: its paper, and its seal when a record fell, are decoded while the row stands
  useEffect(() => {
    if (!has) return;
    return whenIdle(() => { preloadPaper(); if (records > 0) void preloadMedal('seal', SEAL); });
  }, [has, records]);
  if (!data) return null;
  const r = data.review;
  const answer = `${bySessions(r) ? `${r.sessionsDone} of ${r.sessionsPlanned} sessions` : `${fmtVolume(r.volume)} lb lifted`}${records ? `, ${records} ${records === 1 ? 'record' : 'records'}` : ''}`;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`plate press-row wr-link ${className}`} aria-haspopup="dialog" aria-label={`Week ${data.week} report. ${answer}.`}>
        <span className="wr-link-page" aria-hidden="true" />
        <span className="wr-link-text" aria-hidden="true">
          <span className="wr-link-title">Week {data.week} report</span>
          <span className="wr-link-line t-label">{answer}</span>
        </span>
        <Icon name="chevron-right" size={16} className="wr-link-chev" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Week ${data.week} report`} stock="doc">
        <WeekReport date={date} />
      </Sheet>
    </>
  );
}

/** The report as a document: three pages of bone stock, one finding each. Drawn as the body of its sheet. */
export function WeekReport({ date }: { date: string }) {
  const data = useWeekReport(date);
  const root = useRef<HTMLDivElement>(null);
  const plot = useRef<HTMLDivElement>(null);
  const id = data ? `report:${data.dates[0]}` : '';
  // the bars are drawn when their page is first reached, so they rise where they can be seen (Bars decides once)
  const [drawn, setDrawn] = useState(false);
  // ...and held unseen until their width has been measured (see below)
  const [measured, setMeasured] = useState(false);
  const [said, setSaid] = useState('');

  // the sheet is the page: bone stock from edge to edge (the panel is dressed by its data-stock, week-history.css)
  useLayoutEffect(() => {
    const panel = root.current?.closest<HTMLElement>('[data-sheet-panel]');
    if (panel) panel.style.backgroundImage = `url(${PAPER})`;
    if (reducedMotion()) fadeUp(panel ?? null);
  }, []);
  // the bars' page is watched only once the sheet has landed: they never rise under a sheet that is still moving
  useEffect(() => {
    const el = plot.current;
    if (!el || drawn) return;
    if (typeof IntersectionObserver === 'undefined') { setDrawn(true); return; }
    let io: IntersectionObserver | null = null;
    const t = window.setTimeout(() => {
      io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io?.disconnect(); setDrawn(true); } }, { threshold: 0.6 });
      io.observe(el);
    }, reducedMotion() ? 0 : ms.settle);
    return () => { clearTimeout(t); io?.disconnect(); };
  }, [drawn]);
  // Bars learns its width from its first resize report (src/charts/scale.ts), so a chart mounted on screen would
  // stand complete for one frame before it rises. Its plot is held unseen (week-history.css, .wr-plot[data-hold])
  // until that report: this observer's report comes in the same frame, so the plot is shown in the very commit
  // that draws it measured, with its bars at the foot of their rise.
  useLayoutEffect(() => {
    const el = plot.current;
    if (!drawn || measured || !el) return;
    if (typeof ResizeObserver === 'undefined') { setMeasured(true); return; }
    const ro = new ResizeObserver(() => { ro.disconnect(); setMeasured(true); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawn, measured]);
  useEffect(() => { if (!said) return; const t = window.setTimeout(() => setSaid(''), 2400); return () => clearTimeout(t); }, [said]);

  if (!data) return null;
  const { review: r, records, days, unit, dates, week } = data;
  const range = `${fmtShort(dates[0])} to ${fmtShort(dates[6])}`;
  const [note, more] = nextWeek(r);
  const minutes = days.reduce((a, v) => a + v, 0);
  const fmt = unit === 'lb' ? fmtVolume : (v: number) => String(Math.round(v));
  const bars = dates.map((d, i) => ({ label: fmtWeekday(d), value: days[i], text: fmt(days[i]), name: `${fmtWeekday(d, true)}, ${fmtShort(d)}` }));

  const share = async () => {
    const text = [
      `N/G12 Iron Room, week ${week} (${range}).`,
      r.sessionsPlanned > 0 ? `${r.sessionsDone} of ${r.sessionsPlanned} sessions.` : '',
      r.volume > 0 ? `${fmtVolume(r.volume)} lb lifted.` : '',
      records ? `${records} ${records === 1 ? 'record' : 'records'}.` : '',
    ].filter(Boolean).join(' ');
    try {
      if (navigator.share) { await navigator.share({ title: `Week ${week} report`, text }); return; }
      await navigator.clipboard.writeText(text);
      setSaid('Copied');
    } catch (e) {
      // closing the share sheet is not a failure
      if ((e as { name?: string } | null)?.name !== 'AbortError') setSaid('Could not share');
    }
  };

  return (
    <div ref={root} className="wr-doc">
      {/* 1. the answer: one finding, printed with the document (the range just over it; the sentence carries the count) */}
      <section className="wr-page wr-answer" aria-label="The answer">
        <div className="wr-finding">
          <p className="wr-range t-data-s">{range}</p>
          <div className="wr-lead">
            {bySessions(r) ? (
              <p className="wr-fig" aria-label={`${r.sessionsDone} of ${r.sessionsPlanned} sessions`}>
                <span className="wr-big t-numeral-1" aria-hidden="true">{r.sessionsDone}</span>
                <span className="wr-of" aria-hidden="true">
                  <span className="t-numeral-3">of {r.sessionsPlanned}</span>
                  <span className="t-label">sessions</span>
                </span>
              </p>
            ) : (
              <p className="wr-fig" aria-label={`${fmtVolume(r.volume)} pounds lifted`}>
                <span className="wr-vol t-numeral-1" aria-hidden="true">{fmtVolume(r.volume)}</span>
                <span className="t-label" aria-hidden="true">lb lifted</span>
              </p>
            )}
            {/* a record fell: the seal the certificate carries, pressed beside the figure; the sentence says how many */}
            {records > 0 && <span className="wr-seal"><Medal kind="seal" size={SEAL} /></span>}
          </div>
          {data.line && <p className="wr-say">{data.line}</p>}
        </div>
      </section>

      {/* 2. the week */}
      <section className="wr-page wr-week" aria-label="The week">
        <h3 className="t-label">{unit === 'lb' ? 'Pounds lifted a day' : 'Minutes a day'}</h3>
        {data.trend && <p className="wr-say wr-say-2">{data.trend}</p>}
        <div ref={plot} className="wr-plot" data-unit={unit} data-hold={drawn && !measured ? '' : undefined} style={{ '--plot': `${PLOT}px` } as CSSProperties}>
          {drawn
            ? <Bars id={`${id}:bars`} label={`${unit === 'lb' ? 'Pounds lifted' : 'Minutes'} a day, week ${week}`} bars={bars} height={PLOT} unit={unit} format={fmt} />
            : <div className="wr-plot-wait" aria-hidden="true" />}
        </div>
        <dl className="wr-ledger">
          {r.volume > 0 && (
            <div className="wr-row">
              <dt className="t-label">Volume</dt>
              <dd><span className="t-display-3">{fmtVolume(r.volume)}</span><span className="t-label">lb</span></dd>
            </div>
          )}
          {unit === 'min' && minutes > 0 && (
            <div className="wr-row">
              <dt className="t-label">Time</dt>
              <dd><span className="t-display-3">{Math.round(minutes)}</span><span className="t-label">min</span></dd>
            </div>
          )}
          {records > 0 && (
            <div className="wr-row">
              <dt className="t-label">Records</dt>
              <dd><span className="t-display-3">{records}</span></dd>
            </div>
          )}
          {r.weightChange != null && r.weightChange !== 0 && (
            <div className="wr-row">
              <dt className="t-label">Weight, 7-day average</dt>
              <dd data-wrong={r.weightChange > 0 ? '' : undefined} aria-label={`${r.weightChange > 0 ? 'up' : 'down'} ${Math.abs(r.weightChange).toFixed(1)} lb`}>
                {/* Bodoni's minus is a hairline: the sign is set in the text face, tight to its figure */}
                <span className="t-display-3" aria-hidden="true"><span className="wr-sign">{sign(r.weightChange)}</span>{Math.abs(r.weightChange).toFixed(1)}</span>
                <span className="t-label" aria-hidden="true">lb</span>
              </dd>
            </div>
          )}
        </dl>
      </section>

      {/* 3. next week */}
      <section className="wr-page wr-next" aria-label="Next week">
        <h3 className="t-label">Next week</h3>
        <p className="wr-note t-display-3">{keepNames(note)}</p>
        {more && <p className="wr-more t-body">{more}</p>}
        <footer className="wr-foot">
          <Button variant="quiet" size="sm" icon="share" onClick={share}>Share</Button>
          <p className="wr-said t-label" role="status">{said}</p>
        </footer>
      </section>
    </div>
  );
}
