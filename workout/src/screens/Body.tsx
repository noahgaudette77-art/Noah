// PROGRESS (DESIGN.md section 8: report-style charts that draw in and scrub; taste board rows 20 to 23).
//
// Top to bottom: the weight report set straight on the wall (the figure, two labelled changes, one sentence that
// reads the pace, the chart, its range), the page's one lit action in the slot above the tab bar, then the
// measurements ledger, the lifts and the records wall.
//
// Each fact once: the latest reading is the figure at the top and nowhere else. The chart's resting tag is off
// (progress.css) and the ledger starts at the reading before it.
//
// The first render is the report alone, because it is on the critical path of every tab tap. The sections under
// it mount once the page is on stage, one at each idle moment, behind a block as tall as they last stood. A step
// back through history reopens the page where it was scrolled, so then they are built with the page, before the cut.
//
// Logging happens in a sheet: the value is the hero, the scale dial is the input, the date opens a calendar inside
// the sheet, and one lit Save sits where the page's bar does. Waist uses the same sheet. What is stored, and how,
// is unchanged: `save` writes one entry for a date, `remove` deletes one.
// Layout lives in ./progress.css.
import { type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WeightChart } from '../charts/WeightChart';
import { Spark } from '../charts/Spark';
import { Icon } from '../components/Icon';
import { type Lift, RecordsWall, liftBook } from '../components/RecordsWall';
import { ScaleDial } from '../components/ScaleDial';
import { PageHeader } from '../components/Shell';
import { Button, Sheet } from '../components/ui';
import { DAYS, META } from '../data/program';
import type { BodyEntry, SessionLog } from '../data/types';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { setText } from '../lib/summaryCard';
import { today } from '../lib/today';
import { type PaceState, avg7, paceCheck } from '../logic/body';
import { diffDays, fmtLong, fmtShort, weekday } from '../logic/dates';
import { setState, useStore } from '../logic/store';
import { Odometer } from '../motion/Odometer';
import { haptic } from '../motion/haptics';
import { sharedFrom, useAfterCut, useOnStage } from '../motion/route';
import { beat, ms } from '../motion/tokens';
import './progress.css';

const RANGES = [{ k: '4W', days: 28 }, { k: '12W', days: 84 }, { k: 'Year', days: 364 }] as const;
type Range = (typeof RANGES)[number]['k'];
type Measure = 'weight' | 'waist';
const LIMIT = { weight: { min: 120, max: 350, step: 0.2 }, waist: { min: 20, max: 70, step: 0.25 } } as const;
const FIRST_ROWS = 5;
const MINUS = '−';
const signed = (d: number) => `${d < 0 ? MINUS : '+'}${Math.abs(d)}`;
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
/** A long trend thinned to at most `n` readings, evenly, keeping the first and the last. */
const thin = (v: number[], n = 24) => (v.length <= n ? v : Array.from({ length: n }, (_, i) => v[Math.round((i * (v.length - 1)) / (n - 1))]));

/**
 * The plan's weekly rule as one plain sentence: the two-week trend, then what it asks for. The coaching is the
 * plan's own (under 0.8 a week cut 150 to 200 kcal, over 2 add them back); it is said in body type, figures in bone.
 */
function paceLine(p: PaceState | null): ReactNode {
  if (!p) return 'No weigh-ins yet. Log the first one.';
  if (p.state === 'early') return <>Aim for <b>{KEEP('1.0 to 1.5 lb')} a week</b>; your pace shows here in {days(p.daysLeft)}.</>;
  const rate = p.perWeek > 0 ? <>Losing <b>{p.perWeek} lb a week</b></> : p.perWeek < 0 ? <>Gaining <b>{Math.abs(p.perWeek)} lb a week</b></> : <>Level for <b>two weeks</b></>;
  if (p.state === 'on') return <>{rate}, right on pace.</>;
  if (p.state === 'fast') return <>{rate}, faster than the plan: {KEEP('add 150 to 200 kcal')} to protect muscle.</>;
  return <>{rate}{p.perWeek > 0 ? ", short of the plan's 0.8" : ''}: {KEEP('cut 150 to 200 kcal')}, mostly carbs.</>;
}
/** an instruction is read whole: its words never part at the end of a line */
const KEEP = (s: string) => s.replace(/ /g, '\u00a0');

/**
 * The plot's height: what the first screen has left once everything above it, the range control and the action
 * have theirs, so the action never covers the chart's own controls. `under` is what stands between the plot and
 * the tab bar. Measured when the report is laid out (the sentence above wraps), on a resize, when the header grows
 * (the offline line) and when what stands above the plot changes (`key`); never on every render, so a scrub or a
 * rolling figure never forces a layout.
 */
function usePlotHeight(at: RefObject<HTMLElement>, under: number, key: string) {
  const [h, setH] = useState(264);
  useLayoutEffect(() => {
    const pick = () => {
      const el = at.current;
      if (!el) return;
      if (window.innerWidth >= 1024) { setH(320); return; }
      // the tab bar's top edge (with the session bar on it, when one is running), or the screen's foot without one
      const bar = document.querySelector('nav[data-cut-hold="tabbar"]')?.getBoundingClientRect();
      const floor = bar && bar.height > 0 ? bar.top : window.innerHeight;
      setH(Math.round(Math.max(160, Math.min(360, floor - el.getBoundingClientRect().top - under))));
    };
    pick();
    window.addEventListener('resize', pick);
    const head = at.current?.closest('.pg')?.querySelector('.page-header');
    const ro = head && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pick) : null;
    if (head) ro?.observe(head);
    return () => { window.removeEventListener('resize', pick); ro?.disconnect(); };
  }, [under, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return h;
}

/** The segmented control (DESIGN.md section 4): an iron track, the choice on a bone thumb that slides. */
function Seg<K extends string>({ label, options, value, onChange, className = '' }: { label: string; options: readonly K[]; value: K; onChange: (k: K) => void; className?: string }) {
  const at = Math.max(0, options.indexOf(value));
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const to = options[(at + d + options.length) % options.length];
    onChange(to);
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')[options.indexOf(to)]?.focus();
  };
  return (
    <div className={`seg pg-seg ${className}`} role="radiogroup" aria-label={label} onKeyDown={key} style={{ '--n': options.length, '--at': at } as CSSProperties}>
      {options.map((k) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} tabIndex={value === k ? 0 : -1} onClick={() => onChange(k)} className="seg-item">{k}</button>
      ))}
      <span className="pg-seg-thumb" aria-hidden="true"><span className="pg-seg-ink">{options.map((k) => <span key={k}>{k}</span>)}</span></span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The report: the figure, what changed, one sentence, the chart and its range, and the page's one action.
// A finger on the chart puts the reading under it in the figure's place; letting go puts the latest back.
// ---------------------------------------------------------------------------------------------------------------

interface ReportProps {
  body: BodyEntry[];
  today: string;
  /** a session is running: the shell's bar owns the slot, and this page's action stands under the chart, unlit */
  live: boolean;
  /** the action stands in the page, under the chart, not pinned in the slot (a running session, or no reading yet) */
  inline: boolean;
  onOpen: (date: string) => void;
}

const Report = memo(function Report({ body, today: t, live, inline, onOpen }: ReportProps) {
  // the window opens on the smallest range that holds the whole log, so a young log reads as a line and not a mark.
  // With no reading yet it opens on the year: the ghost from start to goal then runs at the plan's own pace.
  const [range, setRange] = useState<Range>(() => { const f = body.find((b) => b.weight != null); return !f ? 'Year' : diffDays(t, f.date) < 28 ? '4W' : '12W'; });
  const [scrub, setScrub] = useState<BodyEntry | null>(null);
  const plotAt = useRef<HTMLDivElement>(null);

  const span = RANGES.find((r) => r.k === range)!.days;
  const weighed = body.filter((b) => b.weight != null);
  const latest = weighed[weighed.length - 1];
  const firstEver = weighed[0];
  const change = latest && firstEver && latest !== firstEver ? +(latest.weight! - firstEver.weight!).toFixed(1) : null;
  const toGoal = latest && latest.weight! > META.goal.weightLb ? +(latest.weight! - META.goal.weightLb).toFixed(1) : null;
  const pace = latest ? paceCheck(body, t) : null;
  const shown = scrub ?? latest;
  const doneToday = body.some((b) => b.date === t && b.weight != null);
  // under the plot: the range control (62), then the pinned bar with its fade (140), or the action in the page (128)
  const plot = usePlotHeight(plotAt, inline ? 190 : 200, `${change != null}|${toGoal != null}|${JSON.stringify(pace)}`);
  // the chart is the one heavy thing here: a scrub (which moves the figure) must not build it again
  const chart = useMemo(() => <WeightChart body={body} today={t} days={span} height={plot} onScrub={setScrub} />, [body, t, span, plot]);
  const direction = change == null || change === 0 ? '' : change < 0 ? 'Down ' : 'Up ';

  return (
    <section className="pg-first" aria-label="Weight">
      {/* the number first */}
      <div className="pg-now">
        {shown ? (
          <p className="pg-fig">
            <Odometer className="t-numeral-2" value={shown.weight!} decimals={1} id="progress-weight-now" animateOnMount />
            <span className="t-label">lb</span>
          </p>
        ) : (
          // no reading yet: a quiet mark in the text face, holding the numeral's line
          <p className="pg-fig" aria-hidden="true"><span className="pg-none">–</span><span className="t-label">lb</span></p>
        )}
        {shown && <p className="pg-date t-label">{shown.date === t ? 'Today' : fmtShort(shown.date)}</p>}
      </div>
      {/* then what changed: only what can be worked out. The word says which way, the colour whether it is good. */}
      {(change != null || toGoal != null) && (
        <div className="pg-stats">
          {change != null && (
            <div className="pg-stat">
              <p className="t-label">{direction}{direction ? 'since' : 'Since'} {fmtShort(firstEver!.date)}</p>
              <p className={`pg-stat-fig ${change < 0 ? 'is-good' : change > 0 ? 'is-bad' : ''}`}>
                <Odometer className="t-numeral-3" value={Math.abs(change)} decimals={1} id="progress-since" animateOnMount delay={beat(1)} />
                <span className="t-label">lb</span>
              </p>
            </div>
          )}
          {toGoal != null && (
            <div className="pg-stat">
              <p className="t-label">To goal</p>
              <p className="pg-stat-fig">
                <Odometer className="t-numeral-3" value={toGoal} decimals={1} id="progress-to-goal" animateOnMount delay={beat(2)} />
                <span className="t-label">lb</span>
              </p>
            </div>
          )}
        </div>
      )}
      {/* one sentence, then the picture */}
      <p className="t-body pg-read">{paceLine(pace)}</p>
      <div ref={plotAt} className="pg-plot">{chart}</div>
      <Seg className="pg-range" label="Chart range" options={RANGES.map((r) => r.k)} value={range} onChange={setRange} />
      {/* the page's one action, in the slot */}
      <div className="pg-dock">
        <div className="gutter mx-auto max-w-5xl">
          {doneToday ? (
            // weighed in today: the bar steps back to a quiet row with one way on (Today's finished session does the same)
            <button type="button" className="pg-done plate press-row" onClick={() => onOpen(t)} aria-haspopup="dialog" aria-label="Weighed in today. Edit the entry.">
              <Icon name="check" size={20} weight="bold" className="shrink-0 text-amber-core" />
              <span className="pg-done-title">Weighed in today</span>
              <span className="pg-done-link">Edit</span>
              <Icon name="chevron-right" size={16} className="shrink-0 text-dim" />
            </button>
          ) : (
            // lit, unless a session is running: then the shell's bar is the one lit thing
            <Button variant={live ? 'secondary' : 'primary'} size="lg" breathe={!live} onClick={() => onOpen(t)} aria-haspopup="dialog">Log a weigh-in</Button>
          )}
        </div>
      </div>
    </section>
  );
});

// ---------------------------------------------------------------------------------------------------------------
// Measurements: every entry but the one the report leads with, as a row of tabular figures, newest first, with the
// change since the entry before it. A row opens that day in the sheet.
// ---------------------------------------------------------------------------------------------------------------

function Ledger({ body, lead, onEdit }: { body: BodyEntry[]; lead: string | null; onEdit: (date: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = [...body].filter((b) => b.weight != null || b.waist != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  // change since the previous entry that had the same measure
  const delta = (i: number, k: Measure) => {
    const v = rows[i][k]; if (v == null) return null;
    for (let j = i - 1; j >= 0; j--) { const p = rows[j][k]; if (p != null) return +(v - p).toFixed(2); }
    return null;
  };
  // the report's own figure is not said twice
  const listed = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.date !== lead).reverse();
  if (!listed.length) return null;
  // a column stands only when it holds data
  const hasWeight = listed.some(({ r }) => r.weight != null), hasWaist = listed.some(({ r }) => r.waist != null);
  const shown = all ? listed : listed.slice(0, FIRST_ROWS);
  // day to day the scale wanders: the changes are said, not judged (the report's own change carries the verdict)
  const change = (d: number | null) => <span>{d ? signed(d) : ''}</span>;
  const said = (r: BodyEntry, i: number) => {
    const dw = delta(i, 'weight'), da = delta(i, 'waist');
    return [fmtLong(r.date), r.weight != null ? `${r.weight.toFixed(1)} lb${dw ? `, ${dw < 0 ? 'down' : 'up'} ${Math.abs(dw)}` : ''}` : '', r.waist != null ? `waist ${r.waist} in${da ? `, ${da < 0 ? 'down' : 'up'} ${Math.abs(da)}` : ''}` : '', 'Edit'].filter(Boolean).join('. ');
  };
  return (
    <section aria-labelledby="pg-measure" data-pg="ledger">
      <div className="pg-head"><h2 id="pg-measure" className="t-heading">Measurements</h2></div>
      <div className="pg-ledger" data-cols={hasWeight && hasWaist ? 'both' : undefined}>
        <div className="pg-ledger-head t-label" aria-hidden="true">
          <span>Date</span>
          {hasWeight && <><span>Weight</span><span>Change</span></>}
          {hasWaist && <><span>Waist</span><span>Change</span></>}
        </div>
        <ul>
          {shown.map(({ r, i }) => (
            <li key={`${r.date}:${i}`}>
              <button type="button" className="pg-row press-row t-data" onClick={() => onEdit(r.date)} aria-haspopup="dialog" aria-label={said(r, i)}>
                <span>{fmtShort(r.date)}</span>
                {hasWeight && <><span>{r.weight != null ? r.weight.toFixed(1) : ''}</span>{change(delta(i, 'weight'))}</>}
                {hasWaist && <><span>{r.waist ?? ''}</span>{change(delta(i, 'waist'))}</>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {listed.length > FIRST_ROWS && (
        <Button variant="quiet" size="sm" className="pg-more" onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${listed.length}`}</Button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Strength: one row a lift, most recent first
// ---------------------------------------------------------------------------------------------------------------

/** lifts in the active program: the ones the exercise page can open */
const PLANNED = new Set(DAYS.flatMap((d) => d.slots.map((s) => s.exerciseId)));

function Strength({ lifts }: { lifts: Lift[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? lifts : lifts.slice(0, FIRST_ROWS);
  return (
    <section aria-labelledby="pg-strength" data-pg="strength">
      <div className="pg-head">
        <h2 id="pg-strength" className="t-heading">Strength</h2>
        {lifts.length > 0 && <p className="t-label">Best set, estimated max</p>}
      </div>
      {lifts.length === 0 ? <p className="t-body-2 pg-note">No lifts logged yet. Each one lists here after your first session.</p> : (
        <ul className="pg-lifts">
          {shown.map((l) => {
            const to = `/exercise/${l.id}`;
            const inside = (
              <>
                <span className="pg-lift-text">
                  <span className="pg-lift-name"><span {...(PLANNED.has(l.id) ? sharedFrom('title', to) : {})}>{l.name}</span></span>
                  <span className="pg-lift-best t-data">{setText(l.best)}</span>
                </span>
                <Spark values={thin(l.trend)} width={64} height={22} id={`progress-lift-${l.id}`} />
              </>
            );
            return (
              <li key={l.id}>
                {/* a lift from an archived program has no page of its own: its row states the figures and leads nowhere */}
                {PLANNED.has(l.id)
                  ? <a href={`#${to}`} onClick={(e) => { e.preventDefault(); navigate(to); }} className="pg-lift press-row">{inside}<Icon name="chevron-right" size={16} /></a>
                  : <div className="pg-lift">{inside}<span className="pg-lift-end" aria-hidden="true" /></div>}
              </li>
            );
          })}
        </ul>
      )}
      {lifts.length > FIRST_ROWS && (
        <Button variant="quiet" size="sm" className="pg-more" onClick={() => setAll(!all)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${lifts.length}`}</Button>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Under the report: the ledger, the lifts, the records wall. Built after the report (see the top of the file).
// ---------------------------------------------------------------------------------------------------------------

const SECTIONS = 3;
/** the height the sections last stood at, so the page is as long as it will be before they mount */
let belowHeight = 0;
/** the history entry Progress last stood on: coming back to it is a step back, which reopens where it was scrolled */
let lastEntry: number | null = null;
const entry = () => {
  const s = typeof history === 'undefined' ? null : (history.state as { idx?: unknown } | null);
  return s && typeof s.idx === 'number' ? s.idx : null;
};
type Idle = Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/** How many of the sections may stand: all of them with the page on a step back; otherwise none until the page is
 *  on stage and its cut is under way, then one more at each idle moment, each its own small commit. */
function useSections(): number {
  const on = useOnStage();
  const past = useAfterCut();
  const [back] = useState(() => { const e = entry(); return e !== null && e === lastEntry; });
  const [n, setN] = useState(0);
  useEffect(() => { if (on) lastEntry = entry(); }, [on]);
  const go = past && (back || on);
  useEffect(() => {
    if (!go || n >= SECTIONS) return;
    if (back) { startTransition(() => setN(SECTIONS)); return; }
    const next = () => startTransition(() => setN((k) => k + 1));
    const w = window as Idle;
    if (w.requestIdleCallback && w.cancelIdleCallback) { const id = w.requestIdleCallback(next, { timeout: 160 }); return () => w.cancelIdleCallback!(id); }
    const id = window.setTimeout(next, 16);
    return () => clearTimeout(id);
  }, [go, n, back]);
  return n;
}

const Below = memo(function Below({ body, sessions, lead, onEdit }: { body: BodyEntry[]; sessions: SessionLog[]; lead: string | null; onEdit: (date: string) => void }) {
  const n = useSections();
  const lifts = useMemo(() => (n > 1 ? liftBook(sessions) : []), [sessions, n > 1]); // eslint-disable-line react-hooks/exhaustive-deps
  const box = useRef<HTMLDivElement>(null);
  // remember how tall the sections stand when they have all just mounted (lists folded), without asking for a layout
  useEffect(() => {
    const el = box.current;
    if (n < SECTIONS || !el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => { belowHeight = e.borderBoxSize?.[0]?.blockSize ?? e.contentRect.height; ro.disconnect(); });
    ro.observe(el);
    return () => ro.disconnect();
  }, [n]);
  return (
    <div ref={box} className="pg-below" style={n < SECTIONS && belowHeight ? { minHeight: belowHeight } : undefined}>
      {n > 0 && <Ledger body={body} lead={lead} onEdit={onEdit} />}
      {n > 1 && <Strength lifts={lifts} />}
      {n > 2 && <RecordsWall lifts={lifts} />}
    </div>
  );
});

// ---------------------------------------------------------------------------------------------------------------
// The weigh-in sheet
// ---------------------------------------------------------------------------------------------------------------

const WD = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const two = (n: number) => String(n).padStart(2, '0');

/** The date control: one month, Monday first. Days ahead of today cannot be picked; a dot marks a day that holds an entry. */
function DatePick({ value, today: t, has, onPick, onKeep }: { value: string; today: string; has: Set<string>; onPick: (d: string) => void; onKeep: () => void }) {
  const [ym, setYm] = useState(() => value.slice(0, 7));
  const [y, m] = ym.split('-').map(Number);
  const first = `${ym}-01`;
  const lead = (weekday(first) + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const step = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setYm(`${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`); };
  const name = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <>
      <div className="cal-head">
        <button type="button" className="cal-step control" onClick={() => step(-1)} aria-label="Previous month"><Icon name="chevron-left" size={17} /></button>
        <p className="t-heading" aria-live="polite">{name}</p>
        <button type="button" className="cal-step control" onClick={() => step(1)} disabled={ym >= t.slice(0, 7)} aria-label="Next month"><Icon name="chevron-right" size={17} /></button>
      </div>
      <div className="cal-grid" data-no-drag="">
        {WD.map((d, i) => <span key={i} className="cal-wd t-data-s" aria-hidden="true">{d}</span>)}
        {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} aria-hidden="true" />)}
        {Array.from({ length: count }, (_, i) => {
          const d = `${ym}-${two(i + 1)}`;
          return (
            <button key={d} type="button" className="cal-day t-data" disabled={d > t} aria-pressed={d === value} aria-label={`${fmtLong(d)}${has.has(d) ? ', has an entry' : ''}`}
              data-today={d === t ? '' : undefined} data-has={has.has(d) ? '' : undefined} onClick={() => onPick(d)}>{i + 1}</button>
          );
        })}
      </div>
      <div className="wi-foot">
        <Button variant="secondary" size="lg" className="wi-save" onClick={onKeep}>Keep {value === t ? 'today' : fmtShort(value)}</Button>
      </div>
    </>
  );
}

interface WeighInProps {
  body: BodyEntry[];
  today: string;
  /** the day the sheet opens on, and the measure under the dial */
  date: string;
  measure: Measure;
  saved: boolean;
  onSave: (date: string, weight: number, waist: number) => void;
  onRemove: (date: string) => void;
  onClose: () => void;
  onMeasure: (m: Measure) => void;
}

function WeighIn({ body, today: t, date: date0, measure, saved, onSave, onRemove, onClose, onMeasure }: WeighInProps) {
  const last = [...body].reverse().find((b) => b.weight != null);
  const lastWaist = [...body].reverse().find((b) => b.waist != null);
  const on = (d: string) => body.find((b) => b.date === d);
  const fit = (v: number, m: Measure) => Math.max(LIMIT[m].min, Math.min(LIMIT[m].max, v));
  const [date, setDate] = useState(date0);
  const [weight, setWeight] = useState(() => fit(on(date0)?.weight ?? last?.weight ?? META.start.weightLb, 'weight'));
  const [waist, setWaist] = useState(() => fit(on(date0)?.waist ?? lastWaist?.waist ?? 40, 'waist'));
  const [view, setView] = useState<'main' | 'date'>('main');
  const [armed, setArmed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [hold, setHold] = useState(0);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const has = useMemo(() => new Set(body.filter((b) => b.weight != null || b.waist != null).map((b) => b.date)), [body]);

  const isWeight = measure === 'weight';
  const lim = LIMIT[measure];
  const value = isWeight ? weight : waist;
  const set = isWeight ? setWeight : setWaist;
  const unit = isWeight ? 'lb' : 'in';
  const nudge = (d: number) => { const to = +fit(+(value + d).toFixed(2), measure).toFixed(2); if (to !== value) set(to); };
  const avg = avg7(body, date);
  // whether the day held an entry when it was opened: decided then, so a save never adds or takes away a row while
  // Save confirms (nothing in the sheet moves under the finger)
  const [exists, setExists] = useState(() => has.has(date0));

  // the calendar takes the sheet at the height it already has, so nothing jumps
  const openDate = () => { setHold(box.current?.offsetHeight ?? 0); setArmed(false); setView('date'); };
  // a day that already holds an entry opens with that entry's figures
  const pick = (d: string) => {
    setDate(d);
    const e = on(d);
    setExists(!!e && (e.weight != null || e.waist != null));
    if (e?.weight != null) setWeight(fit(e.weight, 'weight'));
    if (e?.waist != null) setWaist(fit(e.waist, 'waist'));
    // confirm in place, then go back
    timer.current = window.setTimeout(() => setView('main'), ms.fast);
  };
  const commit = () => {
    if (saved) return;
    onSave(date, weight, waist);
    sound('set-logged'); haptic('success');
    timer.current = window.setTimeout(onClose, ms.base);
  };
  const erase = () => {
    if (!armed) { setArmed(true); haptic('warning'); return; }
    onRemove(date);
    haptic('medium');
    onClose();
  };

  return (
    <div ref={box} className="wi" style={hold ? { minHeight: hold } : undefined}>
      {view === 'date' ? <DatePick value={date} today={t} has={has} onPick={pick} onKeep={() => setView('main')} /> : (
        <>
          <p className="wi-hero">
            <Odometer className="t-numeral-1" value={value} decimals={isWeight ? 1 : 2} group={false} />
            <span className="t-label" aria-hidden="true">{unit}</span>
          </p>
          <ScaleDial key={measure} value={value} onChange={set} step={lim.step} min={lim.min} max={lim.max} unit={unit}
            label={isWeight ? 'Body weight' : 'Waist at the navel'} mark={isWeight ? avg : null} decimals={isWeight ? 1 : 2} />
          <div className="wi-keys">
            <button type="button" className="wi-key control" onClick={() => nudge(-lim.step)} disabled={value <= lim.min} aria-label={`${lim.step} ${unit} less`}><Icon name="minus" size={22} /></button>
            <p className="wi-legend t-label">
              {isWeight
                ? avg != null ? <><i aria-hidden="true" />7-day average <span className="t-data">{avg.toFixed(1)}</span></> : 'After waking, before food.'
                : `At the navel. Goal ${META.goal.waistIn[0]} to ${META.goal.waistIn[1]} in.`}
            </p>
            <button type="button" className="wi-key control" onClick={() => nudge(lim.step)} disabled={value >= lim.max} aria-label={`${lim.step} ${unit} more`}><Icon name="plus" size={22} /></button>
          </div>
          <div className="wi-rows">
            <button type="button" className="wi-row press-row" onClick={openDate}>
              <span>Date</span>
              <span className="t-data">{date === t ? 'Today' : fmtLong(date)}</span>
              <Icon name="chevron-right" size={16} />
            </button>
            <button type="button" className="wi-row press-row" onClick={() => { setArmed(false); onMeasure(isWeight ? 'waist' : 'weight'); }}>
              <span>{isWeight ? 'Waist' : 'Weight'}</span>
              <span className="t-data">{isWeight ? `${waist} in` : `${weight.toFixed(1)} lb`}</span>
              <Icon name="swap" size={16} />
            </button>
            {exists && (
              <button type="button" className={`wi-row press-row ${armed ? 'is-armed' : 'is-quiet'}`} onClick={erase} data-quiet="">
                <span>{armed ? `Tap again to delete ${date === t ? 'today' : fmtShort(date)}` : 'Delete this entry'}</span>
                <Icon name="trash" size={16} />
              </button>
            )}
          </div>
          <p className="sr-only" role="status">{armed ? 'Tap again to delete this entry.' : ''}</p>
          <div className="wi-foot">
            <Button variant="primary" size="lg" className="wi-save" icon={saved ? 'check' : undefined} onClick={commit}>{saved ? 'Saved' : 'Save'}</Button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------------------------

export default function Body() {
  const t = today();
  const body = useStore((s) => s.body);
  const sessions = useStore((s) => s.sessions);
  const live = useStore((s) => !!s.active);
  const [sheet, setSheet] = useState<{ date: string; measure: Measure } | null>(null);
  const [saved, setSaved] = useState(false);

  const save = (date: string, weight: number, waist: number) => {
    setState((s) => ({ ...s, body: [...s.body.filter((b) => b.date !== date), { date, weight, waist }].sort((a, b) => (a.date < b.date ? -1 : 1)) }));
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
  };
  const remove = (d: string) => setState((s) => ({ ...s, body: s.body.filter((b) => b.date !== d) }));

  const open = useCallback((date: string) => setSheet({ date, measure: 'weight' }), []);
  // the reading the report leads with: the ledger does not say it again
  const lead = useMemo(() => body.filter((b) => b.weight != null).pop()?.date ?? null, [body]);
  // no reading yet: the one action stands directly under the plot, where the first one will be drawn
  const inline = live || lead == null;
  // the sheet keeps its name while it leaves
  const title = useRef('Weigh-in');
  if (sheet) title.current = sheet.measure === 'waist' ? 'Waist' : 'Weigh-in';

  return (
    <div className="pg" data-dock={inline ? 'inline' : undefined}>
      <PageHeader title="Progress" line={`Start ${META.start.weightLb} lb, goal ${META.goal.weightLb} lb.`} />
      <div className="gutter mx-auto max-w-5xl pg-cols">
        <Report body={body} today={t} live={live} inline={inline} onOpen={open} />
        <Below body={body} sessions={sessions} lead={lead} onEdit={open} />
      </div>
      <div className="pg-end" aria-hidden="true" />

      <Sheet open={!!sheet} onClose={() => setSheet(null)} title={title.current}>
        {sheet && (
          <WeighIn body={body} today={t} date={sheet.date} measure={sheet.measure} saved={saved} onSave={save} onRemove={remove}
            onClose={() => setSheet(null)} onMeasure={(measure) => setSheet((s) => (s ? { ...s, measure } : s))} />
        )}
      </Sheet>
    </div>
  );
}
