// Today's three rings, read from what is already stored (nothing here writes): the session's sets, the day's habits and
// its cardio. Drawn in once the page is on stage, as the habits ring always was (the cut must not restyle a ring mid-move).
import { useEffect, useId, useState } from 'react';
import type { DayPlan, SessionLog } from '../data/types';
import { HABITS } from '../data/program';
import { setsDone, setsTotal } from '../logic/session';
import { useStore } from '../logic/store';
import { afterCut, cutting, useOnStage } from '../motion/route';
import { Odometer } from '../motion/Odometer';

// each ring's colour is a blend of three of the app's own tones, dark where the arc starts to bright where it has got to
type RingRow = { key: string; label: string; done: number; total: number; colour: string; mix: [string, string, string]; unit?: string };

/** The rings for one day: lifting (sets), habits, and cardio (blocks), each only where the day has it. */
export function TodayRings({ plan, date, live }: { plan: DayPlan; date: string; live: SessionLog | null }) {
  const sessions = useStore((s) => s.sessions);
  const habits = useStore((s) => s.habits);
  const logged = live ?? sessions.find((s) => s.date === date && s.dayKey === plan.key) ?? null;
  const planned = plan.slots.reduce((n, sl) => n + sl.sets, 0);
  const lift = logged && logged.exercises.length ? { done: setsDone(logged), total: setsTotal(logged) } : { done: 0, total: planned };
  const day = (habits[date] ?? {}) as Record<string, boolean | undefined>;
  const habitsDone = HABITS.filter((h) => day[h.id]).length;
  const cardioTotal = plan.cardio.length;
  const cardioDone = logged ? logged.cardioDone.filter((id) => plan.cardio.some((c) => c.id === id)).length : 0;
  const rows: RingRow[] = [];
  if (planned > 0) rows.push({ key: 'lift', label: 'Lift', done: lift.done, total: lift.total, colour: 'var(--amber)', mix: ['var(--amber-deep)', 'var(--amber)', 'var(--amber-core)'], unit: 'sets' });
  rows.push({ key: 'habits', label: 'Habits', done: habitsDone, total: HABITS.length, colour: 'var(--bone)', mix: ['var(--dim)', 'var(--bone-2)', 'var(--bone-hi)'] });
  if (cardioTotal > 0) {
    const mins = plan.cardio.reduce((n, c) => n + c.minutes, 0);
    rows.push({ key: 'cardio', label: plan.cardio[0].kind === 'incline-walk' ? 'Walk' : 'Cardio', done: cardioDone ? mins : 0, total: mins, colour: 'var(--cut)', mix: ['var(--blood)', 'var(--cut)', 'var(--amber)'], unit: 'min' });
  }

  // drawn in once on stage, after any cut has passed; from then on a change animates in place
  const on = useOnStage();
  const [drawn, setDrawn] = useState(() => !cutting() && on);
  useEffect(() => { if (drawn || !on) return; return afterCut(() => requestAnimationFrame(() => setDrawn(true))); }, [drawn, on]);

  // WHOOP's home dials: one thick arc per thing, its figure in the middle, its name in capitals underneath
  const uid = useId().replace(/:/g, '');
  const size = 112, stroke = 12, rad = size / 2 - stroke / 2 - 1, c = 2 * Math.PI * rad;
  return (
    <section className="tr" aria-label={rows.map((r) => `${r.label} ${r.done} of ${r.total}`).join(', ')}>
      {rows.map((r, i) => {
        const v = r.total > 0 ? Math.min(1, r.done / r.total) : 0;
        return (
          <div key={r.key} className="tr-dial" aria-hidden="true" data-full={drawn && v >= 1 ? '' : undefined} style={{ ['--c' as string]: r.colour, ['--v' as string]: drawn ? String(v) : '0' }}>
            <div className="tr-dial-face">
              <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                {/* runs from the arc's start (12 o'clock) round to 6 o'clock: the arc warms as it travels */}
                <defs>
                  <linearGradient id={`${uid}-${r.key}`} gradientUnits="userSpaceOnUse" x1={size} y1={size / 2} x2={0} y2={size / 2}>
                    <stop offset="0" style={{ stopColor: r.mix[0] }} />
                    <stop offset="0.45" style={{ stopColor: r.mix[1] }} />
                    <stop offset="1" style={{ stopColor: r.mix[2] }} />
                  </linearGradient>
                </defs>
                <circle className="tr-track" cx={size / 2} cy={size / 2} r={rad} fill="none" strokeWidth={stroke} />
                <circle className="tr-arc" cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={`url(#${uid}-${r.key})`} strokeWidth={stroke} strokeLinecap="round"
                  strokeDasharray={c} strokeDashoffset={drawn ? c * (1 - v) : c} transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  style={{ opacity: v > 0 ? 1 : 0, transitionDelay: drawn ? `${i * 120}ms` : '0ms' }} />
              </svg>
              <span className="tr-dial-in"><Odometer value={r.done} className="tr-fig" animateOnMount speed="arrive" delay={i * 0.12} id={`tr-${r.key}`} group={false} /><small>/{r.total}</small></span>
            </div>
            <span className="tr-dial-label">{r.label}{r.unit ? ` · ${r.unit}` : ''}</span>
          </div>
        );
      })}
    </section>
  );
}
