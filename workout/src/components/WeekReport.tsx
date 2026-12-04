// THE WEEKLY REPORT (DESIGN.md sections 3 and 8; taste board row 19): a one-page statement for a finished week,
// printed on bone stock in ink. A small title, one answer in Bodoni (sessions done of planned; pounds lifted when
// the week held no planned session), the week as seven small bars, one sentence that reads it, a ledger of two or
// three lines, the focus for next week, and a quiet Share. One blood seal, only if a record fell that week.
//
//   <WeekReport date="2026-12-13" />        the report for the program week holding that date; nothing if the
//                                           week has no logged work
//   <WeekReportLink date="2026-12-13" />    one row that leads to it on Week (for Today, on a week's last day)
//   weekReport(sessions, body, habits, d)   the figures themselves
//
// Every number comes from src/logic/motivation.ts (weeklyReview, sessionPRs); nothing is stored. The first time the
// page comes into view in a session it is set down, its figure rolls, its bars rise and the seal is pressed last;
// after that it is simply there. Styles: src/screens/week-history.css.
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CARDIO, dayForSession } from '../data/program';
import type { BodyEntry, HabitDay, SessionLog } from '../data/types';
import { fmtVolume } from '../lib/format';
import { navigate } from '../lib/router';
import { fmtShort, fmtWeekday } from '../logic/dates';
import { estimateDay } from '../logic/estimate';
import { type WeeklyReview, hasWork, sessionPRs, weeklyReview } from '../logic/motivation';
import { volume } from '../logic/progression';
import { programDay, weekDates } from '../logic/schedule';
import { sessionMinutes } from '../logic/session';
import { useStore } from '../logic/store';
import { Odometer } from '../motion/Odometer';
import { useOnStage } from '../motion/route';
import { beat, ms, reducedMotion } from '../motion/tokens';
import { Icon } from './Icon';
import { Medal } from './Medal';
import { Button } from './ui';
import '../screens/week-history.css';

const PAPER = `${import.meta.env.BASE_URL}assets/iron/paper-bone.webp`;
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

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
  /** the one sentence */
  line: string;
}

/** The line under the bars: how the week went against the plan, then against the week before. */
function verdict(r: WeeklyReview): string {
  const short = r.sessionsPlanned - r.sessionsDone;
  const dv = r.volumeLast > 0 && r.volume > 0 ? Math.round((100 * (r.volume - r.volumeLast)) / r.volumeLast) : null;
  const vol = dv == null ? '' : dv === 0 ? 'Volume level with the week before.' : `Volume ${dv > 0 ? 'up' : 'down'} ${Math.abs(dv)}% on the week before.`;
  const head = r.sessionsPlanned === 0 ? '' : short <= 0 ? 'Every session done.' : r.sessionsDone === 0 ? 'No planned session logged.' : `${WORDS[short] ?? short} session${short === 1 ? '' : 's'} short.`;
  return [head, vol].filter(Boolean).join(' ');
}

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
  return {
    week: programDay(dates[0]).week, dates, review, days, unit,
    records: logged.reduce((n, s) => n + sessionPRs(sessions, s).length, 0),
    line: verdict(review),
  };
}

function useWeekReport(date: string | null) {
  const sessions = useStore((s) => s.sessions);
  const body = useStore((s) => s.body);
  const habits = useStore((s) => s.habits);
  return useMemo(() => (date ? weekReport(sessions, body, habits, date) : null), [sessions, body, habits, date]);
}

/** pounds as a figure that can roll: 850, 4.7k, 40.6k (the same form as fmtVolume) */
const volumeFigure = (n: number) => {
  if (n < 1000) return { value: Math.round(n), decimals: 0, suffix: '' };
  const v = Math.floor(n / 100) / 10;
  return { value: v, decimals: Number.isInteger(v) ? 0 : 1, suffix: 'k' };
};
const sign = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '');

/** the tab bar and the fade above it: the page counts as in view once it clears this much of the bottom edge */
const BAR = 96;
const inView = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight - BAR; };
/** a figure stays with its unit when the line breaks */
const bound = (text: string) => text.replace(/(\d) (?=(?:lb|s|g|min|reps?)\b)/g, '$1\u00a0');

/** reports that have arrived this session: a revisit shows them at rest */
const arrived = new Set<string>();
/** set by <WeekReportLink>: the next report that mounts brings itself into view */
let focusNext = false;

export function WeekReport({ date, className = '' }: { date: string; className?: string }) {
  const data = useWeekReport(date);
  const page = useRef<HTMLElement>(null);
  const id = data ? `report:${data.dates[0]}` : '';
  const [phase, setPhase] = useState<'rest' | 'wait' | 'arrive'>('rest');
  const [said, setSaid] = useState('');

  // Its one arrival, decided on stage (a page prepared off screen for its cut waits). On screen: at once. Below
  // the fold: it stays as it is until the page first moves (a capture of the whole page still shows it), then
  // waits out of sight and arrives as it enters.
  const on = useOnStage();
  useLayoutEffect(() => {
    const el = page.current;
    if (!on || !el || !id || arrived.has(id)) return;
    if (reducedMotion() || typeof IntersectionObserver === 'undefined') { arrived.add(id); return; }
    if (inView(el)) { arrived.add(id); setPhase('arrive'); return; }
    let io: IntersectionObserver | null = null;
    const arm = () => {
      if (inView(el)) { arrived.add(id); return; }
      setPhase('wait');
      io = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        io?.disconnect(); arrived.add(id); setPhase('arrive');
      }, { rootMargin: `0px 0px -${BAR}px 0px` });
      io.observe(el);
    };
    window.addEventListener('scroll', arm, { passive: true, once: true });
    return () => { window.removeEventListener('scroll', arm); io?.disconnect(); };
  }, [id, on]);

  // opened from the line on Today: once the page is on stage and its cut has landed, the page moves to the report
  useEffect(() => {
    const el = page.current;
    if (!on || !el || !focusNext) return;
    focusNext = false;
    const t = window.setTimeout(() => {
      const top = el.getBoundingClientRect().top + window.scrollY - 68;
      window.scrollTo({ top: Math.max(0, top), behavior: reducedMotion() ? 'auto' : 'smooth' });
    }, ms.settle);
    return () => clearTimeout(t);
  }, [id, on]);

  useEffect(() => { if (!said) return; const t = window.setTimeout(() => setSaid(''), 2400); return () => clearTimeout(t); }, [said]);

  if (!data) return null;
  const { review: r, records, days, unit, dates, week } = data;
  const range = `${fmtShort(dates[0])} to ${fmtShort(dates[6])}`;
  // the headline the data supports best: sessions against the plan; pounds when the week held none of the planned ones
  const bySessions = r.sessionsPlanned > 0 && (r.sessionsDone > 0 || r.volume === 0);
  const vol = volumeFigure(r.volume);
  const peak = Math.max(...days);
  // the figure rolls only once the page has arrived; until then it is plain type (and takes no part in the memory)
  const live = phase === 'arrive' || arrived.has(id);
  const lead = bySessions
    ? { value: r.sessionsDone, decimals: 0, suffix: '', text: String(r.sessionsDone), of: `of ${r.sessionsPlanned}`, unit: 'sessions' }
    : { ...vol, text: fmtVolume(r.volume), of: '', unit: 'lb lifted' };
  const words = `${lead.text} ${lead.of ? `${lead.of} ` : ''}${lead.unit}`;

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
    <section className={`wr-wrap gutter ${className}`} aria-label={`Week ${week} report`}>
      <article ref={page} className="doc wr" style={{ backgroundImage: `url(${PAPER})` }}
        data-wait={phase === 'wait' ? '' : undefined} data-arrive={phase === 'arrive' ? '' : undefined}>
        <header className="wr-top">
          <h2 className="wr-title">Week {week} report</h2>
          <p className="t-data-s">{range}</p>
        </header>

        <div className="wr-lead">
          <p className="wr-fig" aria-label={words}>
            {live
              ? <Odometer className="t-numeral-1" value={lead.value} decimals={lead.decimals} suffix={lead.suffix || undefined} id={`${id}:lead`} animateOnMount speed="arrive" delay={beat(1)} />
              : <span className="t-numeral-1" aria-hidden="true">{lead.text}</span>}
            {lead.of && <span className="t-numeral-3" aria-hidden="true">{lead.of}</span>}
            <span className="t-label" aria-hidden="true">{lead.unit}</span>
          </p>
          {records > 0 && <Medal kind="seal" figure={records} size={92} className="wr-seal" label={`${records} ${records === 1 ? 'record' : 'records'} this week`} />}
        </div>

        <ol className="wr-bars" aria-label={`${unit === 'lb' ? 'Pounds lifted' : 'Minutes'} a day: ${dates.map((d, i) => `${fmtWeekday(d, true)} ${Math.round(days[i]).toLocaleString('en-US')}`).join(', ')}`}>
          {dates.map((d, i) => (
            <li key={d} className="wr-bar" aria-hidden="true">
              <span className="wr-bar-plot">
                {days[i] > 0
                  ? <i style={{ '--h': Math.max(0.06, days[i] / peak).toFixed(4), '--i': i } as CSSProperties} />
                  : <i data-zero="" />}
              </span>
              <span className="t-data-s">{fmtWeekday(d).slice(0, 1)}</span>
            </li>
          ))}
        </ol>

        {data.line && <p className="wr-line">{data.line}</p>}

        <dl className="wr-ledger">
          <div className="wr-row">
            <dt className="t-label">Volume</dt>
            <dd><span className="t-display-3">{fmtVolume(r.volume)}</span><span className="t-label">lb</span></dd>
          </div>
          <div className="wr-row">
            <dt className="t-label">Records</dt>
            <dd>{records ? <span className="t-display-3">{records}</span> : <span className="wr-none">None</span>}</dd>
          </div>
          {r.weightChange != null && (
            <div className="wr-row">
              <dt className="t-label">Weight change, 7-day average</dt>
              <dd data-wrong={r.weightChange > 0 ? '' : undefined} aria-label={`${r.weightChange > 0 ? 'up' : r.weightChange < 0 ? 'down' : 'level,'} ${Math.abs(r.weightChange).toFixed(1)} lb`}>
                {/* Bodoni's minus is a hairline: the sign is set in the text face, tight to its figure */}
                <span className="t-display-3" aria-hidden="true">{r.weightChange !== 0 && <span className="wr-sign">{sign(r.weightChange)}</span>}{Math.abs(r.weightChange).toFixed(1)}</span><span className="t-label" aria-hidden="true">lb</span></dd>
            </div>
          )}
        </dl>

        <div className="wr-next">
          <h3 className="t-label">Next week</h3>
          <p className="t-body-2">{bound(r.focus)}</p>
        </div>

        <footer className="wr-foot">
          <Button variant="quiet" size="sm" icon="share" onClick={share}>Share</Button>
          <p className="wr-said t-label" role="status">{said}</p>
        </footer>
      </article>
    </section>
  );
}

/**
 * One row that leads to the report on Week: its title and its answer. Use it where the report itself would be a
 * second copy (Today, on the week's last day). Renders nothing when the week has no report.
 */
export function WeekReportLink({ date, className = '' }: { date: string; className?: string }) {
  const data = useWeekReport(date);
  if (!data) return null;
  const r = data.review;
  const go = (e: React.MouseEvent) => { e.preventDefault(); focusNext = true; navigate('/week'); };
  return (
    <a href="#/week" onClick={go} className={`plate press-row wr-link ${className}`} aria-label={`Week ${data.week} report. ${r.sessionsDone} of ${r.sessionsPlanned} sessions. Open it.`}>
      <span className="min-w-0 flex-1">
        <span className="wr-link-title">Week {data.week} report</span>
        <span className="wr-link-line t-label">{r.sessionsPlanned > 0 ? `${r.sessionsDone} of ${r.sessionsPlanned} sessions` : `${fmtVolume(r.volume)} lb lifted`}</span>
      </span>
      <Icon name="chevron-right" size={16} className="shrink-0 text-dim" />
    </a>
  );
}
