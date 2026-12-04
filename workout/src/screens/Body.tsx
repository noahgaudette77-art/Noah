// PROGRESS (DESIGN.md section 8: report-style charts that draw in and scrub; taste board rows 20 to 23).
//
// Top to bottom: the weight report set straight on the wall (the figure, two labelled changes, one sentence that
// reads the pace, the chart, its range), the page's one lit action in the slot above the tab bar, then the
// measurements ledger, the lifts and the records wall.
//
// Logging happens in a sheet: the value is the hero, the scale dial is the input, the date opens a calendar inside
// the sheet, and one lit Save sits where the page's bar does. Waist uses the same sheet. What is stored, and how,
// is unchanged: `save` writes one entry for a date, `remove` deletes one.
// Layout lives in ./progress.css.
import { type CSSProperties, type KeyboardEvent, type RefObject, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { WeightChart } from '../charts/WeightChart';
import { Spark } from '../charts/Spark';
import { Icon } from '../components/Icon';
import { type Lift, RecordsWall, liftBook } from '../components/RecordsWall';
import { ScaleDial } from '../components/ScaleDial';
import { PageHeader } from '../components/Shell';
import { Button, Sheet } from '../components/ui';
import { DAYS, META } from '../data/program';
import type { BodyEntry } from '../data/types';
import { navigate } from '../lib/router';
import { sound } from '../lib/sound';
import { setText } from '../lib/summaryCard';
import { today } from '../lib/today';
import { type PaceState, avg7, paceCheck } from '../logic/body';
import { fmtLong, fmtShort, weekday } from '../logic/dates';
import { setState, useStore } from '../logic/store';
import { Odometer, type OdometerProps, formatFigure } from '../motion/Odometer';
import { haptic } from '../motion/haptics';
import { sharedFrom, useAfterCut } from '../motion/route';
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

/** The plan's weekly rule as one plain reading: the two-week trend, and what it asks for. */
function paceWords(p: PaceState): { lead: string; rest: string } {
  if (p.state === 'early') return { lead: `Pace check in ${days(p.daysLeft)}.`, rest: 'Weigh in every morning and aim for 1.0 to 1.5 lb a week.' };
  const lead = p.perWeek > 0 ? `Down ${p.perWeek} lb a week.` : p.perWeek < 0 ? `Up ${Math.abs(p.perWeek)} lb a week.` : 'Level for two weeks.';
  if (p.state === 'on') return { lead, rest: 'On pace. Keep going.' };
  if (p.state === 'fast') return { lead, rest: 'That is over 2. Add 150 to 200 kcal to protect muscle.' };
  return { lead, rest: `${p.perWeek > 0 ? 'The plan needs 0.8. ' : ''}Cut 150 to 200 kcal, mostly carbs.` };
}

/**
 * The plot's height: what the first screen has left once everything above it, the range control and the bar have
 * theirs, so the page's action never covers the chart's own controls. Measured, because the sentence above wraps.
 */
function usePlotHeight(at: RefObject<HTMLElement>, live: boolean) {
  const [h, setH] = useState(264);
  useLayoutEffect(() => {
    const pick = () => {
      const el = at.current;
      if (!el) return;
      if (window.innerWidth >= 1024) { setH(320); return; }
      const top = el.getBoundingClientRect().top + window.scrollY;
      // under the plot: the range control (62), then the bar's fade and the bar (192), or the inline bar and the shell's session bar
      setH(Math.round(Math.max(160, Math.min(320, window.innerHeight - top - (live ? 310 : 260)))));
    };
    pick();
    window.addEventListener('resize', pick);
    // the header can grow after the page is up (the offline line)
    const head = at.current?.closest('.pg')?.querySelector('.page-header');
    const ro = head && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(pick) : null;
    if (head) ro?.observe(head);
    return () => { window.removeEventListener('resize', pick); ro?.disconnect(); };
  });
  return h;
}

/**
 * True once the page is the one on stage. A page is mounted ahead of its cut, off screen (src/motion/route.tsx),
 * where a figure's arrival would be spent unseen; this turns true when the cut makes the page the stage.
 */
function useOnStage(at: RefObject<HTMLElement>) {
  const [on, setOn] = useState(false);
  useLayoutEffect(() => {
    const host = at.current?.closest('[data-route-ahead]');
    if (!host) { setOn(true); return; }
    const mo = new MutationObserver(() => { if (!host.hasAttribute('data-route-ahead')) { mo.disconnect(); setOn(true); } });
    mo.observe(host, { attributes: true, attributeFilter: ['data-route-ahead'] });
    return () => mo.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return on;
}
/** A figure that rolls in the first time it is seen: plain text in the same cells until the page is on stage. */
function Fig({ staged, ...p }: OdometerProps & { staged: boolean }) {
  if (staged) return <Odometer animateOnMount {...p} />;
  return <span className={p.className} style={{ fontVariantNumeric: 'lining-nums tabular-nums' }}>{p.prefix}{formatFigure(p.value, p.decimals)}</span>;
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
// Measurements: every entry as a row of tabular figures, newest first, with the change since the entry before it.
// A row opens that day in the sheet.
// ---------------------------------------------------------------------------------------------------------------

function Ledger({ body, onEdit }: { body: BodyEntry[]; onEdit: (date: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = [...body].filter((b) => b.weight != null || b.waist != null).sort((a, b) => (a.date < b.date ? -1 : 1));
  // change since the previous entry that had the same measure
  const delta = (i: number, k: Measure) => {
    const v = rows[i][k]; if (v == null) return null;
    for (let j = i - 1; j >= 0; j--) { const p = rows[j][k]; if (p != null) return +(v - p).toFixed(2); }
    return null;
  };
  if (!rows.length) return null;
  // a column stands only when it holds data
  const hasWeight = rows.some((r) => r.weight != null), hasWaist = rows.some((r) => r.waist != null);
  const shown = rows.map((r, i) => ({ r, i })).reverse().slice(0, all ? undefined : FIRST_ROWS);
  const Change = ({ d }: { d: number | null }) => <span>{d ? signed(d) : ''}</span>;
  const said = (r: BodyEntry, i: number) => {
    const dw = delta(i, 'weight'), da = delta(i, 'waist');
    return [fmtLong(r.date), r.weight != null ? `${r.weight.toFixed(1)} lb${dw ? `, ${dw < 0 ? 'down' : 'up'} ${Math.abs(dw)}` : ''}` : '', r.waist != null ? `waist ${r.waist} in${da ? `, ${da < 0 ? 'down' : 'up'} ${Math.abs(da)}` : ''}` : '', 'Edit'].filter(Boolean).join('. ');
  };
  return (
    <section aria-labelledby="pg-measure" data-pg="ledger">
      <div className="pg-head"><h2 id="pg-measure" className="t-heading">Measurements</h2></div>
      <div className="pg-ledger" data-waist={hasWeight && hasWaist ? '' : undefined}>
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
                {hasWeight && <><span>{r.weight != null ? r.weight.toFixed(1) : ''}</span><Change d={delta(i, 'weight')} /></>}
                {hasWaist && <><span>{r.waist ?? ''}</span><Change d={delta(i, 'waist')} /></>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {rows.length > FIRST_ROWS && (
        <Button variant="quiet" size="sm" className="pg-more" onClick={() => setAll(!all)} aria-expanded={all}>{all ? `Show the last ${FIRST_ROWS}` : `Show all ${rows.length}`}</Button>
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
      {lifts.length === 0 ? <p className="t-body-2 pg-note">No lifts logged yet. They list here after your first session.</p> : (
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
                  : <div className="pg-lift">{inside}<span className="w-4 shrink-0" aria-hidden="true" /></div>}
              </li>
            );
          })}
        </ul>
      )}
      {lifts.length > FIRST_ROWS && (
        <Button variant="quiet" size="sm" className="pg-more" onClick={() => setAll(!all)} aria-expanded={all}>{all ? `Show the last ${FIRST_ROWS}` : `Show all ${lifts.length}`}</Button>
      )}
    </section>
  );
}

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
  // the row stays as it was while Save confirms: nothing in the sheet moves under the finger
  const exists = has.has(date) && !saved;

  // the calendar takes the sheet at the height it already has, so nothing jumps
  const openDate = () => { setHold(box.current?.offsetHeight ?? 0); setArmed(false); setView('date'); };
  // a day that already holds an entry opens with that entry's figures
  const pick = (d: string) => {
    setDate(d);
    const e = on(d);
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

/** the height the sections under the report last had, so the page is as long as it will be before they mount */
let belowHeight = 0;

export default function Body() {
  const t = today();
  const body = useStore((s) => s.body);
  const sessions = useStore((s) => s.sessions);
  const live = useStore((s) => !!s.active);
  const [range, setRange] = useState<Range>('12W');
  const [sheet, setSheet] = useState<{ date: string; measure: Measure } | null>(null);
  const [scrub, setScrub] = useState<BodyEntry | null>(null);
  const [saved, setSaved] = useState(false);
  const plotAt = useRef<HTMLDivElement>(null);
  const plot = usePlotHeight(plotAt, live);
  const past = useAfterCut();
  const root = useRef<HTMLDivElement>(null);
  const staged = useOnStage(root);

  const save = (date: string, weight: number, waist: number) => {
    setState((s) => ({ ...s, body: [...s.body.filter((b) => b.date !== date), { date, weight, waist }].sort((a, b) => (a.date < b.date ? -1 : 1)) }));
    setSaved(true);
    setTimeout(() => setSaved(false), 1600);
  };
  const remove = (d: string) => setState((s) => ({ ...s, body: s.body.filter((b) => b.date !== d) }));

  const span = RANGES.find((r) => r.k === range)!.days;
  const weighed = body.filter((b) => b.weight != null);
  const latest = weighed[weighed.length - 1];
  const firstEver = weighed[0];
  const change = latest && firstEver && latest !== firstEver ? +(latest.weight! - firstEver.weight!).toFixed(1) : null;
  const toGoal = latest && latest.weight! > META.goal.weightLb ? +(latest.weight! - META.goal.weightLb).toFixed(1) : null;
  const read = latest ? paceWords(paceCheck(body, t)) : { lead: 'No weigh-ins yet.', rest: 'Log the first one.' };
  const shown = scrub ?? latest;
  const doneToday = body.some((b) => b.date === t && b.weight != null);
  const lifts = useMemo(() => (past ? liftBook(sessions) : []), [sessions, past]);

  const below = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (past && below.current) belowHeight = below.current.offsetHeight; });

  const open = (date: string, measure: Measure = 'weight') => setSheet({ date, measure });
  // the sheet keeps its name while it leaves
  const title = useRef('Weigh-in');
  if (sheet) title.current = sheet.measure === 'waist' ? 'Waist' : 'Weigh-in';

  return (
    <div ref={root} className="pg" data-dock={live ? 'inline' : undefined}>
      <PageHeader title="Progress" line={`Start ${META.start.weightLb} lb, goal ${META.goal.weightLb} lb.`} />
      <div className="gutter mx-auto max-w-5xl pg-cols">
        <section className="pg-first" aria-label="Weight">
          {/* the number first */}
          <div className="pg-now">
            <p className="pg-fig">
              {shown
                ? <Fig staged={staged} className="t-numeral-2" value={shown.weight!} decimals={1} id="progress-weight-now" />
                : <span className="pg-none" role="img" aria-label="No reading">– –</span>}
              <span className="t-label">lb</span>
            </p>
            {shown && <p className="pg-date t-label">{shown.date === t ? 'Today' : fmtShort(shown.date)}</p>}
          </div>
          {/* then what changed: only what can be worked out */}
          {(change != null || toGoal != null) && (
            <div className="pg-stats">
              {change != null && (
                <div className="pg-stat">
                  <p className="t-label">Since {fmtShort(firstEver!.date)}</p>
                  <p className={`pg-stat-fig ${change < 0 ? 'is-good' : change > 0 ? 'is-bad' : ''}`}>
                    <Fig staged={staged} className="t-numeral-3" value={change} decimals={1} prefix={change > 0 ? '+' : undefined} id="progress-since" delay={beat(1)} />
                    <span className="t-label">lb</span>
                  </p>
                </div>
              )}
              {toGoal != null && (
                <div className="pg-stat">
                  <p className="t-label">To goal</p>
                  <p className="pg-stat-fig">
                    <Fig staged={staged} className="t-numeral-3" value={toGoal} decimals={1} id="progress-to-goal" delay={beat(2)} />
                    <span className="t-label">lb</span>
                  </p>
                </div>
              )}
            </div>
          )}
          {/* one sentence, then the picture */}
          <p className="t-body pg-read"><b>{read.lead}</b> {read.rest}</p>
          <div ref={plotAt} className="pg-plot">
            <WeightChart body={body} today={t} days={span} height={plot} onScrub={setScrub} />
          </div>
          <Seg className="pg-range" label="Chart range" options={RANGES.map((r) => r.k)} value={range} onChange={setRange} />
          {/* the page's one action, in the slot */}
          <div className="pg-dock" data-fold-skip="">
            <div className="gutter mx-auto max-w-5xl">
              {doneToday ? (
                <button type="button" className="pg-done plate press-row" onClick={() => open(t)} aria-haspopup="dialog" aria-label="Weighed in today. Edit the entry.">
                  <Icon name="check" size={20} weight="bold" className="shrink-0 text-amber-core" />
                  <span className="pg-done-title">Weighed in today</span>
                  <span className="pg-done-link">Edit</span>
                  <Icon name="chevron-right" size={16} className="shrink-0 text-dim" />
                </button>
              ) : (
                // lit, unless a session is running: then the shell's bar is the one lit thing
                <Button variant={live ? 'secondary' : 'primary'} size="lg" breathe onClick={() => open(t)} aria-haspopup="dialog">Log a weigh-in</Button>
              )}
            </div>
          </div>
        </section>

        {past ? (
          <div ref={below} className="pg-below">
            <Ledger body={body} onEdit={(d) => open(d)} />
            <Strength lifts={lifts} />
            <RecordsWall lifts={lifts} />
          </div>
        ) : <div className="pg-below" style={{ height: belowHeight }} aria-hidden="true" />}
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
