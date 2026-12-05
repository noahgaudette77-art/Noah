// THE WEEKLY REPORT (DESIGN.md sections 3 and 8; taste board rows 18 and 19): a document on bone stock, set in ink,
// read in a full-height sheet one finding per screenful:
//   1  the answer   the week's range, sessions done of planned in Bodoni (pounds lifted when the week held none of
//                   the planned sessions), one sentence, and the blood seal pressed in when a record fell
//   2  the week     pounds lifted a day as seven bars, each with its value and unit printed above it; then a ledger
//                   of what moved (volume, records, weight), leaving out anything that is zero or none
//   3  next week    the one thing to do next week, and Share
//
//   <WeekReportLink date="2026-12-13" />    a 64 px row (Week; Today on a week's last days) that opens the report
//                                           in its sheet. Nothing when the week has no logged work.
//   <WeekReport date="2026-12-13" />        the document itself, as the body of that sheet
//   weekReport(sessions, body, habits, d)   the figures
//
// Every number comes from src/logic/motivation.ts (weeklyReview, sessionPRs); nothing is stored. The sheet arrives
// complete (src/components/Sheet.tsx). Two things happen once a session per report: the seal is pressed when the
// sheet has settled, and the bars rise when their page is first scrolled to. Styles: src/screens/week-history.css.
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Bars } from '../charts/Bars';
import { CARDIO, dayForSession } from '../data/program';
import type { BodyEntry, HabitDay, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { type WeeklyReview, hasWork, sessionPRs, weeklyReview } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay, weekDates } from '../logic/schedule';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { firstReveal } from '../motion/Odometer';
import { reducedMotion } from '../motion/tokens';
import { Icon } from './Icon';
import { Medal } from './Medal';
import { Button, Sheet } from './ui';
import '../screens/week-history.css';

const PAPER = `${import.meta.env.BASE_URL}assets/iron/paper-bone.webp`;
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
/** the bars' plot, in px (Bars draws the day labels under it) */
const PLOT = 196;

/**
 * One row that opens the report: a small page of bone stock with the answer on it, the report's name and its one
 * line. 64 px, the height of the rows it sits among. Renders nothing when the week has no report.
 */
export function WeekReportLink({ date, className = '' }: { date: string; className?: string }) {
  const data = useWeekReport(date);
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const r = data.review;
  const lead = bySessions(r);
  const answer = `${lead ? `${r.sessionsDone} of ${r.sessionsPlanned} sessions` : `${fmtVolume(r.volume)} lb lifted`}${data.records ? `, ${data.records} ${data.records === 1 ? 'record' : 'records'}` : ''}`;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`plate press-row wr-link ${className}`} aria-haspopup="dialog" aria-label={`Week ${data.week} report. ${answer}.`}>
        <span className="wr-link-page" aria-hidden="true">{lead ? r.sessionsDone : ''}</span>
        <span className="wr-link-text" aria-hidden="true">
          <span className="wr-link-title">Week {data.week} report</span>
          <span className="wr-link-line t-label">{answer}</span>
        </span>
        <Icon name="chevron-right" size={16} className="wr-link-chev" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Week ${data.week} report`}>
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
  // the seal is pressed once a session per report, as the sheet settles; after that it is simply there
  const [stamp, setStamp] = useState(false);
  const stamped = useRef(false);
  // the bars are drawn when their page is first reached, so they rise where they can be seen (Bars decides once)
  const [drawn, setDrawn] = useState(false);
  const [said, setSaid] = useState('');

  // the sheet is the page: bone stock from edge to edge
  useLayoutEffect(() => {
    const panel = root.current?.closest<HTMLElement>('[data-sheet-panel]');
    if (panel) panel.style.backgroundImage = `url(${PAPER})`;
  }, []);
  useLayoutEffect(() => {
    if (stamped.current || !id || !data?.records) return;
    stamped.current = true;
    if (!reducedMotion() && firstReveal(`${id}:seal`)) setStamp(true);
  }, [id, data?.records]);
  useEffect(() => {
    const el = plot.current;
    if (!el || drawn) return;
    if (typeof IntersectionObserver === 'undefined') { setDrawn(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); setDrawn(true); } }, { threshold: 0.6 });
    io.observe(el);
    return () => io.disconnect();
  }, [drawn]);
  useEffect(() => { if (!said) return; const t = window.setTimeout(() => setSaid(''), 2400); return () => clearTimeout(t); }, [said]);

  if (!data) return null;
  const { review: r, records, days, unit, dates, week } = data;
  const range = `${fmtShort(dates[0])} to ${fmtShort(dates[6])}`;
  const [note, more] = split(bound(r.focus));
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
      {/* 1. the answer */}
      <section className="wr-page wr-answer" aria-label="The answer">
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
          {records > 0 && (
            <span className="wr-seal" data-stamp={stamp ? '' : undefined}>
              <Medal kind="seal" figure={records} size={104} label={`${records} ${records === 1 ? 'record' : 'records'} this week`} />
            </span>
          )}
        </div>
        {data.line && <p className="wr-say">{data.line}</p>}
      </section>

      {/* 2. the week */}
      <section className="wr-page wr-week" aria-label="The week">
        <h3 className="t-label">{unit === 'lb' ? 'Pounds lifted a day' : 'Minutes a day'}</h3>
        {data.trend && <p className="wr-say wr-say-2">{data.trend}</p>}
        <div ref={plot} className="wr-plot" data-unit={unit} style={{ '--plot': `${PLOT}px` } as CSSProperties}>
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
        <p className="wr-note t-display-3">{note}</p>
        {more && <p className="wr-more t-body">{more}</p>}
        <footer className="wr-foot">
          <Button variant="quiet" size="sm" icon="share" onClick={share}>Share</Button>
          <p className="wr-said t-label" role="status">{said}</p>
        </footer>
      </section>
    </div>
  );
}
