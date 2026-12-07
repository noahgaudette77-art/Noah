// PROGRESS (DESIGN.md section 8: report-style charts that draw in and scrub; taste board rows 20 to 23).
//
// Top to bottom: the weight report set straight on the wall (the figure, two labelled changes, one sentence that
// reads the pace, the chart, its range), the page's one lit action in the slot above the tab bar (on a phone too short
// to hold the report above it, in the page just under the first screen: Plot), then the measurements ledger, the lifts
// and the records wall.
//
// Each fact once, where it is read: the header line is the goal alone; the start is said where it is read against
// (the change's label and the chart's guide). The chart's tag shows only under a finger (progress.css), and the figure
// holds today's reading meanwhile. The ledger lists every entry, the report's own reading marked Latest, so every
// weigh-in has its row and its Edit.
//
// The first render is the report alone, because it is on the critical path of every tab tap. The sections under
// it mount once the page is on stage, one at each idle moment, behind a block as tall as they last stood. A step
// back through history reopens the page where it was scrolled, so then they are built with the page, before the cut.
//
// Logging happens in a sheet: the value is the hero, the scale dial is the input, the date opens a calendar inside
// the sheet, and one lit Save sits where the page's bar does. Waist uses the same sheet. Save writes only what was
// entered (`putEntry`): the measure on the dial, and the other one only if it was changed in the sheet. It merges
// into that day's entry and never fills a measure from a default or another day. `remove` deletes one day.
// Layout lives in ./progress.css.
import { type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject, memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { WeightChart } from '../charts/WeightChart';
import { Spark } from '../charts/Spark';
import { Icon } from '../components/Icon';
import { type Lift, RecordsWall, liftBook } from '../components/RecordsWall';
import { ScaleDial } from '../components/ScaleDial';
import { PageHeader } from '../components/Shell';
import { Button, SetText, Sheet } from '../components/ui';
import { META } from '../data/program';
import type { BodyEntry, SessionLog } from '../data/types';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { today } from '../lib/today';
import { avg7 } from '../logic/body';
import { diffDays, fmtLong, fmtShort, weekday } from '../logic/dates';
import { e1rm, planFor, weekLeft } from '../logic/motivation';
import { featuredDay, strengthDays } from '../logic/schedule';
import { setState, useStore } from '../logic/store';
import { Odometer } from '../motion/Odometer';
import { haptic } from '../motion/haptics';
import { sharedFrom, useAfterCut, useOnStage } from '../motion/route';
import { beat, ms } from '../motion/tokens';
import './progress.css';

const RANGES = [{ k: '4W', days: 28 }, { k: '12W', days: 84 }, { k: 'Year', days: 364 }] as const;
type Range = (typeof RANGES)[number]['k'];
export type Measure = 'weight' | 'waist';
const LIMIT = { weight: { min: 120, max: 350, step: 0.2 }, waist: { min: 20, max: 70, step: 0.25 } } as const;
const FIRST_ROWS = 5;
/** the sign of a change that goes against the plan: a gain while it cuts toward a lighter goal, a loss while it builds */
const AGAINST = META.goal.weightLb < META.start.weightLb ? 1 : -1;
const MINUS = '−';
const signed = (d: number) => `${d < 0 ? MINUS : '+'}${Math.abs(d)}`;
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
/** A long trend thinned to at most `n` readings, evenly, keeping the first and the last. */
const thin = (v: number[], n = 24) => (v.length <= n ? v : Array.from({ length: n }, (_, i) => v[Math.round((i * (v.length - 1)) / (n - 1))]));
const byDate = (a: BodyEntry, b: BodyEntry) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

// ---------------------------------------------------------------------------------------------------------------
// What the log says, and how one weigh-in is written into it. Pure (tests/progress-body.test.ts).
// ---------------------------------------------------------------------------------------------------------------

export type Weighed = BodyEntry & { weight: number };
/** every entry that holds a weight, oldest first */
export const weighIns = (body: BodyEntry[]): Weighed[] => body.filter((b): b is Weighed => b.weight != null).sort(byDate);

/**
 * One weigh-in written into the log. The day's entry keeps everything it already held and takes only the measures
 * given, so a measure that was not entered is never written: no default, nothing carried over from another day.
 * Still one entry a day (any older duplicates of the day fold into it), oldest first.
 */
export function putEntry(body: BodyEntry[], date: string, given: Entered): BodyEntry[] {
  const held = body.filter((b) => b.date === date).reduce<BodyEntry>((e, b) => ({ ...e, ...b }), { date });
  const next: BodyEntry = { ...held, date, ...(given.weight != null ? { weight: given.weight } : {}), ...(given.waist != null ? { waist: given.waist } : {}) };
  return [...body.filter((b) => b.date !== date), next].sort(byDate);
}
export type Entered = { weight?: number; waist?: number };
/** What the sheet's Save hands over: the measure on the dial (Save confirms it), and the other only if it was
 *  changed in the sheet. A starting value nobody touched (the 40 in default, another day's figure) never goes. */
export const entered = (dial: Measure, touched: Record<Measure, boolean>, v: { weight: number; waist: number }): Entered =>
  ({ ...(dial === 'weight' || touched.weight ? { weight: v.weight } : {}), ...(dial === 'waist' || touched.waist ? { waist: v.waist } : {}) });

/** The plan's band, in lb lost a week: under it the plan cuts 150 to 200 kcal, over it adds them back (the rule
 *  `paceCheck` in src/logic/body.ts states). A pace is read once the weigh-ins span two weeks. */
const BAND = [0.8, 2] as const;
const PACE_SPAN = 14;

export interface WeightRead {
  first: Weighed;
  latest: Weighed;
  /** latest minus first, lb, to one decimal; null while there is one weigh-in */
  change: number | null;
  /** lb lost a week over the same span (negative: gained); null until the weigh-ins span two weeks */
  perWeek: number | null;
  /** how the plan reads that pace */
  verdict: 'slow' | 'on' | 'fast' | null;
  /** days of weigh-ins still to come before the pace is read */
  daysLeft: number;
}

/**
 * The report's one reading of the log, so the figure and the sentence can never disagree: from the first weigh-in
 * to the latest, the change, and the weekly pace over that same span (0.4 lb over two weeks is 0.2 lb a week).
 */
export function readWeight(body: BodyEntry[]): WeightRead | null {
  const w = weighIns(body);
  if (!w.length) return null;
  const first = w[0], latest = w[w.length - 1];
  const span = diffDays(latest.date, first.date);
  const change = w.length > 1 ? +(latest.weight - first.weight).toFixed(1) || 0 : null;
  const perWeek = change != null && span >= PACE_SPAN ? +((first.weight - latest.weight) / (span / 7)).toFixed(1) || 0 : null;
  const verdict = perWeek == null ? null : perWeek < BAND[0] ? 'slow' : perWeek > BAND[1] ? 'fast' : 'on';
  return { first, latest, change, perWeek, verdict, daysLeft: Math.max(1, PACE_SPAN - span) };
}

/**
 * The plan's weekly rule as one plain sentence: the pace, then what it asks for. The coaching is the plan's own
 * (under 0.8 a week cut 150 to 200 kcal, over 2 add them back); it is said in body type, figures in bone.
 */
function paceLine(r: WeightRead): ReactNode {
  if (r.perWeek == null) return <>Aim for <b>{KEEP('1.0 to 1.5 lb')} a week</b>; your pace shows here in {days(r.daysLeft)}.</>;
  const lb = Math.abs(r.perWeek).toLocaleString('en-US');
  const rate = r.perWeek > 0 ? <>Losing <b>{lb} lb a week</b></> : r.perWeek < 0 ? <>Gaining <b>{lb} lb a week</b></> : <>Holding <b>level</b></>;
  if (r.verdict === 'on') return <>{rate}, right on pace.</>;
  if (r.verdict === 'fast') return <>{rate}, faster than the plan: {KEEP('add 150 to 200 kcal')} to protect muscle.</>;
  return <>{rate}{r.perWeek > 0 ? `, short of the plan’s ${BAND[0]}` : ''}: {KEEP('cut 150 to 200 kcal')}, mostly carbs.</>;
}
/** an instruction is read whole: its words never part at the end of a line */
const KEEP = (s: string) => s.replace(/ /g, '\u00a0');

/** the plot's height as last read: a page built again (after a session takes the pages down) draws at once at it */
let plotRead = 0;
/** whether the first screen last read too short to hold the action: a page built again opens with it there */
let belowRead = false;

/** The chart's bounds on a phone. Under 140 it stops reading as a line (its 26 px lane and 24 px of dates leave 90 for
 *  it); over 360 it is a wall of air. Only a phone too short for anything else takes it to 112 (`below`, under). */
const PLOT_MIN = 140, PLOT_MAX = 360, PLOT_FLOOR = 112;
/**
 * Where the page's action stands (progress.css, .pg[data-dock]):
 *   bar     pinned in the slot above the tab bar, the same slot as Today's Start bar
 *   inline  in the page, 24 px under the range control: while a session runs (the shell's bar owns the slot), or before
 *           the first reading (the action stands where the first one will be drawn)
 *   below   in the page a section (48 px) under the range control, under the first screen: a short phone
 */
export type Dock = 'bar' | 'inline' | 'below';
/**
 * What the first screen stands under the plot, from its foot down to the floor of the room, by where the action
 * stands. First the range control (12 and its 50), then:
 *   bar     the 64 px bar, the 36 px over the tab bar and the slot's 40 px fade, whose clear top 2 px the range
 *           control may touch (138)
 *   inline  24 px, the 64 px action, and 4 px clear of the tab bar's 36 px fade (128)
 *   below   only 8 px clear of the tab bar's fade (44): the first screen ends on the range control
 */
const UNDER: Record<Dock, number> = { bar: 200, inline: 190, below: 106 };

/**
 * The first screen as a phone lays it out: from the room under the plot's top (`free`: the probe's height less the
 * plot's top, scrolled to the top), whether the action goes below it and how tall the chart is drawn. Where the action
 * stays, the range control and the action stand whole under the chart (a chart of PLOT_MIN at least); where it goes,
 * the range control ends clear of the tab bar's fade. Pure (tests/progress-dock.test.ts).
 */
export function firstScreen(free: number, dock: Exclude<Dock, 'below'>, mayGoBelow: boolean): { below: boolean; plot: number } {
  const below = mayGoBelow && free - UNDER[dock] < PLOT_MIN;
  const room = free - UNDER[below ? 'below' : dock];
  return { below, plot: Math.round(Math.max(below ? PLOT_FLOOR : PLOT_MIN, Math.min(PLOT_MAX, room))) };
}

/**
 * The chart at the height the first screen leaves it: the room from the plot's top down to the tab bar (and the
 * session bar while one runs), less what stands under the plot (UNDER: the range control, then the action where it
 * stands), so the action never covers the chart's own controls. The room is a probe (.pg-probe, progress.css): a fixed
 * box as tall as the screen above those bars.
 *
 * A short phone (an SE, a 640 px Android) cannot hold the report, its chart at 140 and the range control above the
 * action. There the action goes `below` (reported up through `onBelow`): it stands in the page a section under the
 * range control, and the first screen ends on the range control, whole and clear of the tab bar's fade, the chart
 * taking the room down to it. The action is one short scroll away, never half under a bar, and the range control
 * never stands under it. A running session's page goes below the same way when its bar leaves no room. Before the
 * first reading the action is what the page asks for, so it stays (`mayGoBelow` false): the chart gives way first.
 *
 * It is read in a ResizeObserver's reports, which come after the browser's own layout and before the frame is painted,
 * so the page is never laid out for it, and only when something that decides the height has changed size: the screen
 * (the probe), the header (the offline line) and everything above the plot (`above`: the sentence wraps, a change
 * appears). Where the action stands changes none of those, so a reading is never undone by its own result. A page
 * kept off screen is never laid out, so it is never reported and nothing is read there; a page prepared for its cut is
 * laid out exactly where it will stand, and is read there, so the cut opens on the chart at its height and the action
 * in its place. Until the first reading the plot keeps the height it was last read at (264 the first time) and the
 * action the place it last had. A reading that changes either is drawn in a task of its own while the page is still
 * being prepared (unseen, before its cut), and in the same frame once it is on screen (flushSync), so neither is ever
 * seen at the old reading. Only the chart renders again: a scrub, a rolling figure or a range change reads nothing.
 */
function Plot({ above, dock, mayGoBelow, below, onBelow, body, today: t, days: span }: {
  above: RefObject<HTMLElement>;
  /** where the action stands while the first screen has room for it */
  dock: Exclude<Dock, 'below'>;
  /** whether the action may leave the first screen when it has no room there */
  mayGoBelow: boolean;
  below: boolean;
  onBelow: (below: boolean) => void;
  body: BodyEntry[]; today: string; days: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const probe = useRef<HTMLElement>(null);
  const [h, setH] = useState(() => plotRead || 264);
  const drawn = useRef(h);
  drawn.current = h;
  const placed = useRef(below);
  placed.current = below;
  const on = useOnStage();
  const seen = useRef(on);
  seen.current = on;
  useLayoutEffect(() => {
    const el = box.current, room = probe.current, top = above.current;
    if (!el || !room || !top || typeof ResizeObserver === 'undefined') return;
    const head = el.closest('.pg')?.querySelector<HTMLElement>(':scope > .page-header');
    const ro = new ResizeObserver(() => {
      const floor = room.getBoundingClientRect().height;
      // nothing to read against: the page has no box
      if (!(floor > 0)) return;
      let v = 320, low = false;
      // a wide screen: the action stands under the chart in its column, always
      if (window.innerWidth < 1024) {
        // the room under the plot's top as the first screen has it: scrolled to the top, whatever the page on screen
        // is scrolled to
        const fit = firstScreen(floor - (el.getBoundingClientRect().top + window.scrollY), dock, mayGoBelow);
        v = fit.plot;
        low = fit.below;
      }
      plotRead = v;
      belowRead = low;
      if (v === drawn.current && low === placed.current) return;
      drawn.current = v;
      placed.current = low;
      const draw = () => { setH(v); onBelow(low); };
      if (seen.current) flushSync(draw); else draw();
    });
    for (const n of [room, top, head]) if (n) ro.observe(n);
    return () => ro.disconnect();
  }, [dock, mayGoBelow]); // eslint-disable-line react-hooks/exhaustive-deps
  // the chart is the one heavy thing here: it is built again only when its data, its range or its height change
  const chart = useMemo(() => <WeightChart body={body} today={t} days={span} height={h} />, [body, t, span, h]);
  return (
    <div ref={box} className="pg-plot">
      <i ref={probe} className="pg-probe" aria-hidden="true" />
      {chart}
    </div>
  );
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
// The figure is today's reading and holds still while a finger scrubs the chart: the reading under the finger is
// said once, in the chart's own tag above its point (taste board row 22), never by rolling the figure.
// ---------------------------------------------------------------------------------------------------------------

interface ReportProps {
  body: BodyEntry[];
  today: string;
  /** a session is running: the shell's bar owns the slot, and this page's action stands under the chart, unlit */
  live: boolean;
  /** the action stands in the page, under the chart, not pinned in the slot (a running session, or no reading yet) */
  inline: boolean;
  /** the first screen is too short to hold the action: it stands under it, in the page (Plot) */
  below: boolean;
  onBelow: (below: boolean) => void;
  onOpen: (date: string) => void;
}

const Report = memo(function Report({ body, today: t, live, inline, below, onBelow, onOpen }: ReportProps) {
  // the window opens on four weeks, with or without a reading, so the control never jumps when the first one lands;
  // a log older than that opens on twelve, so it reads as a line and not a smudge
  const [range, setRange] = useState<Range>(() => { const f = weighIns(body)[0]; return !f || diffDays(t, f.date) < 28 ? '4W' : '12W'; });
  const above = useRef<HTMLDivElement>(null);

  const span = RANGES.find((r) => r.k === range)!.days;
  // one reading of the log for the figure, the change and the sentence
  const read = useMemo(() => readWeight(body), [body]);
  const latest = read?.latest;
  const change = read?.change ?? null;
  const toGoal = latest && latest.weight > META.goal.weightLb ? +(latest.weight - META.goal.weightLb).toFixed(1) : null;
  const doneToday = body.some((b) => b.date === t && b.weight != null);
  const direction = change == null || change === 0 ? '' : change < 0 ? 'Down ' : 'Up ';

  return (
    <section className="pg-first" aria-label="Weight">
      {/* everything above the plot, in one box: when it changes size, the plot's height is read again */}
      <div ref={above}>
        {/* the number first */}
        <div className="pg-now">
          {latest ? (<>
            <p className="pg-fig">
              <Odometer className="t-numeral-2" value={latest.weight} decimals={1} id="progress-weight-now" />
              <span className="t-label">lb</span>
            </p>
            <p className="pg-date t-label">{latest.date === t ? 'Today' : fmtShort(latest.date)}</p>
          </>) : (
            // no reading yet: the one line stands in the figure's slot, at its height
            <p className="pg-empty t-body">No weigh-ins yet. Log the first one.</p>
          )}
        </div>
        {/* then what changed: only what can be worked out. The word says which way, the colour whether it is good. */}
        {(change != null || toGoal != null) && (
          <div className="pg-stats">
            {change != null && (
              <div className="pg-stat">
                <p className="t-label">{direction}{direction ? 'since' : 'Since'} {fmtShort(read!.first.date)}</p>
                <p className={`pg-stat-fig ${change < 0 ? 'is-good' : change > 0 ? 'is-bad' : ''}`}>
                  <Odometer className="t-numeral-3" value={Math.abs(change)} decimals={1} id="progress-since" delay={beat(1)} />
                  <span className="t-label">lb</span>
                </p>
              </div>
            )}
            {toGoal != null && (
              <div className="pg-stat">
                <p className="t-label">To goal</p>
                <p className="pg-stat-fig">
                  <Odometer className="t-numeral-3" value={toGoal} decimals={1} id="progress-to-goal" delay={beat(2)} />
                  <span className="t-label">lb</span>
                </p>
              </div>
            )}
          </div>
        )}
        {/* one sentence, then the picture */}
        {read && <p className="t-body pg-read">{paceLine(read)}</p>}
      </div>
      {/* under the plot: the range control, then the action, pinned, in the page, or under the first screen (UNDER) */}
      <Plot above={above} dock={inline ? 'inline' : 'bar'} mayGoBelow={!!read} below={below} onBelow={onBelow} body={body} today={t} days={span} />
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
// Measurements: every entry, newest first, as a row of tabular figures with the change since the entry before it.
// The reading the report leads with is among them, marked Latest, so it opens like any other day: every weigh-in
// has its Edit, today's or not. A row opens that day in the sheet.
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
  // every entry, the report's own among them
  const listed = rows.map((r, i) => ({ r, i })).reverse();
  if (!listed.length) return null;
  // the report's reading: the newest entry that holds its weight (`weighIns` picks the same one). Under a newer entry
  // that holds only a waist it is the latest weight, and says so.
  const at = listed.findIndex(({ r }) => r.date === lead && r.weight != null);
  const mark = at === 0 ? 'Latest' : 'Latest weight';
  // a column stands only when it holds data
  const hasWeight = listed.some(({ r }) => r.weight != null), hasWaist = listed.some(({ r }) => r.waist != null);
  const shown = all ? listed : listed.slice(0, FIRST_ROWS);
  // day to day the scale wanders: a change is said, not praised. Only one that went against the plan (a gain while
  // the plan cuts) is marked, in the cut (DESIGN rule 2).
  const change = (d: number | null) => <span className={d && Math.sign(d) === AGAINST ? 'is-against' : undefined}>{d ? signed(d) : ''}</span>;
  const said = (r: BodyEntry, i: number, latest: boolean) => {
    const dw = delta(i, 'weight'), da = delta(i, 'waist');
    return [latest ? mark : '', fmtLong(r.date), r.weight != null ? `${r.weight.toFixed(1)} lb${dw ? `, ${dw < 0 ? 'down' : 'up'} ${Math.abs(dw)}` : ''}` : '', r.waist != null ? `waist ${r.waist} in${da ? `, ${da < 0 ? 'down' : 'up'} ${Math.abs(da)}` : ''}` : '', 'Edit'].filter(Boolean).join('. ');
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
          {shown.map(({ r, i }, k) => (
            <li key={`${r.date}:${i}`}>
              <button type="button" className="pg-row press-row t-data" onClick={() => onEdit(r.date)} aria-haspopup="dialog" aria-label={said(r, i, k === at)}
                data-latest={k === at ? '' : undefined}>
                <span className="pg-row-date">{fmtShort(r.date)}{k === at && <span className="pg-row-mark t-label">{mark}</span>}</span>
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
// Strength: one row a lift, most recent first. Every lift opens its own page (an archived one too), so every row
// is a link with a chevron. The name on its own line; under it the best set, the trend and the estimated max.
// ---------------------------------------------------------------------------------------------------------------

/** sessions before a trend says anything: under three, the slot stays empty */
const TREND_FROM = 3;

/**
 * What stands in a lift's trend slot: the rule its own page puts beside the estimate (estimateAside in
 * ExerciseDetail.tsx; kept to the same test so the row and the page never disagree). A line once it can show a
 * change, three different values or more; before that it is said, in the label style: "Same as Nov 30" when the latest
 * session matched the best, "Up 5 lb on Dec 14" when the latest session raised it, otherwise since when the best has
 * stood. Values are compared as the figure reads them, in whole pounds (or reps), oldest first.
 */
export function trendAside(points: readonly { date: string; v: number }[], unit: 'lb' | 'reps'): { spark: true } | { spark: false; text: string } | null {
  if (!points.length) return null;
  const vals = points.map((p) => Math.round(p.v));
  if (new Set(vals).size >= 3) return { spark: true };
  const best = Math.max(...vals);
  const first = vals.indexOf(best);
  const last = vals.length - 1;
  if (vals[last] === best && first < last) return { spark: false, text: `Same as ${fmtShort(points[first].date)}` };
  if (first === last && last > 0) return { spark: false, text: `Up ${best - Math.max(...vals.slice(0, last))} ${unit} on ${fmtShort(points[last].date)}` };
  return { spark: false, text: `Since ${fmtShort(points[first].date)}` };
}

function Strength({ lifts }: { lifts: Lift[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? lifts : lifts.slice(0, FIRST_ROWS);
  return (
    <section aria-labelledby="pg-strength" data-pg="strength">
      <div className="pg-head pg-head-lifts">
        <h2 id="pg-strength" className="t-heading">Strength</h2>
        {lifts.length > 0 && <p className="t-label">Best set, estimated max</p>}
      </div>
      {lifts.length === 0 ? <p className="t-body-2 pg-note">Your lifts appear after the first session.</p> : (
        <ul className="pg-lifts">
          {shown.map((l) => {
            const to = `/exercise/${l.id}`;
            // a bodyweight lift's estimate is its reps, which its best set already says
            const loaded = l.best.weight > 0;
            const max = loaded ? Math.round(e1rm(l.best)) : null;
            // a flat run draws no line: it is said, as the lift's page says it
            const aside = l.trend.length >= TREND_FROM ? trendAside(l.trend, loaded ? 'lb' : 'reps') : null;
            return (
              <li key={l.id}>
                <a href={`#${to}`} onClick={(e) => { e.preventDefault(); navigate(to); }} className="pg-lift press-row">
                  <span className="pg-lift-name"><span {...sharedFrom('title', to)}>{l.name}</span></span>
                  <span className="pg-lift-best"><span className="sr-only">Best set </span><SetText weight={l.best.weight} reps={l.best.reps} /></span>
                  <span className="pg-lift-trend">
                    {aside?.spark ? <Spark values={thin(l.trend.map((p) => p.v))} width={64} height={22} id={`progress-lift-${l.id}`} />
                      : aside ? <span className="t-label">{aside.text}</span> : null}
                  </span>
                  <span className="pg-lift-max">{max != null && <><span className="sr-only">Estimated max </span><span className="t-data">{max}</span> <span className="t-label">lb</span></>}</span>
                  <Icon name="chevron-right" size={16} />
                </a>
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

/**
 * The lifts the plan has next, in its order: the session Today shows for `t` (day one's before the program starts),
 * then the sessions still left this week, then every strength day. An empty records wall names its blanks from here
 * when fewer than three lifts have been logged.
 */
function planLifts(sessions: SessionLog[], t: string): string[] {
  const fd = featuredDay(t);
  const days = fd.started ? [planFor(sessions, t), ...weekLeft(sessions, t)] : [fd.plan];
  return [...new Set([...days, ...strengthDays()].flatMap((d) => d.slots.map((s) => s.exerciseId)))];
}

const Below = memo(function Below({ body, sessions, today: t, lead, onEdit }: { body: BodyEntry[]; sessions: SessionLog[]; today: string; lead: string | null; onEdit: (date: string) => void }) {
  const n = useSections();
  const lifts = useMemo(() => (n > 1 ? liftBook(sessions) : []), [sessions, n > 1]); // eslint-disable-line react-hooks/exhaustive-deps
  // the plan's lifts are only asked for by a wall with nothing struck and fewer than three lifts logged
  const plan = useMemo(() => (n > 2 && lifts.length < 3 && !lifts.some((l) => l.record) ? planLifts(sessions, t) : []), [n > 2, lifts, sessions, t]); // eslint-disable-line react-hooks/exhaustive-deps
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
      {n > 2 && <RecordsWall lifts={lifts} plan={plan} />}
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
  /** what was entered, and only that: a measure that was not is left out */
  onSave: (date: string, what: Entered) => void;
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
  // where each dial starts: the day's own figure, else the last one logged (else the plan's start, or 40 in). Only a
  // starting point: a measure is saved when it is on the dial at Save, or was changed in this sheet.
  const [weight, setWeight] = useState(() => fit(on(date0)?.weight ?? last?.weight ?? META.start.weightLb, 'weight'));
  const [waist, setWaist] = useState(() => fit(on(date0)?.waist ?? lastWaist?.waist ?? 40, 'waist'));
  /** the measures changed in this sheet (by the dial, the keys or the keyboard) */
  const [touched, setTouched] = useState<Record<Measure, boolean>>({ weight: false, waist: false });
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
  const set = (v: number) => {
    (isWeight ? setWeight : setWaist)(v);
    if (!touched[measure]) setTouched((k) => ({ ...k, [measure]: true }));
  };
  const unit = isWeight ? 'lb' : 'in';
  // the other measure, as this day's entry will hold it: its own figure for the day, or one set in this sheet
  const other: Measure = isWeight ? 'waist' : 'weight';
  const otherHeld = touched[other] || on(date)?.[other] != null;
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
    onSave(date, entered(measure, touched, { weight, waist }));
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
            <button type="button" className="wi-row press-row" onClick={() => { setArmed(false); onMeasure(other); }}>
              <span>{isWeight ? 'Waist' : 'Weight'}</span>
              {otherHeld
                ? <span className="t-data">{isWeight ? `${waist} in` : `${weight.toFixed(1)} lb`}</span>
                : <span className="wi-row-none t-label">Not logged</span>}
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

  // only what was entered, merged into the day's entry (putEntry)
  const save = (date: string, what: Entered) => {
    setState((s) => ({ ...s, body: putEntry(s.body, date, what) }));
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
  };
  const remove = (d: string) => setState((s) => ({ ...s, body: s.body.filter((b) => b.date !== d) }));

  // the page's action logs a weigh-in; a ledger row opens its day on the measure it holds (a waist-only day on the
  // waist), so Save confirms what is there
  const open = useCallback((date: string) => setSheet({ date, measure: 'weight' }), []);
  const held = useRef(body);
  held.current = body;
  const edit = useCallback((date: string) => {
    const e = held.current.find((b) => b.date === date);
    setSheet({ date, measure: e && e.weight == null && e.waist != null ? 'waist' : 'weight' });
  }, []);
  const weighed = useMemo(() => weighIns(body), [body]);
  // the reading the report leads with: the ledger marks its row Latest
  const lead = weighed[weighed.length - 1]?.date ?? null;
  // no reading yet: the one action stands directly under the plot, where the first one will be drawn
  const inline = live || lead == null;
  // a short phone: the action stands under the first screen, in the page (Plot reads it)
  const [below, setBelow] = useState(() => belowRead);
  const dock: Dock = below ? 'below' : inline ? 'inline' : 'bar';
  // the sheet keeps its name while it leaves
  const title = useRef('Weigh-in');
  if (sheet) title.current = sheet.measure === 'waist' ? 'Waist' : 'Weigh-in';

  return (
    <div className="pg" data-dock={dock === 'bar' ? undefined : dock} data-live={live ? '' : undefined}>
      {/* the goal alone, in one wording with or without a reading: the start is said where it is read against, in the
          change's label and the chart's guide */}
      <PageHeader title="Progress" line={`Goal ${META.goal.weightLb} lb.`} />
      <div className="gutter mx-auto max-w-5xl pg-cols">
        <Report body={body} today={t} live={live} inline={inline} below={below} onBelow={setBelow} onOpen={open} />
        <Below body={body} sessions={sessions} today={t} lead={lead} onEdit={edit} />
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
