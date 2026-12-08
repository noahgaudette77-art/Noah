// Today's three rings, read from what is already stored (nothing here writes): the session's sets, the day's habits and
// its cardio. Drawn in once the page is on stage, as the habits ring always was (the cut must not restyle a ring mid-move).
import { useEffect, useState } from 'react';
import type { DayPlan, SessionLog } from '../data/types';
import { HABITS } from '../data/program';
import { setsDone, setsTotal } from '../logic/session';
import { useStore } from '../logic/store';
import { afterCut, cutting, useOnStage } from '../motion/route';

type RingRow = { key: string; label: string; done: number; total: number; colour: string; unit?: string };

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
  if (planned > 0) rows.push({ key: 'lift', label: 'Lift', done: lift.done, total: lift.total, colour: 'var(--amber)', unit: 'sets' });
  rows.push({ key: 'habits', label: 'Habits', done: habitsDone, total: HABITS.length, colour: 'var(--bone)' });
  if (cardioTotal > 0) {
    const mins = plan.cardio.reduce((n, c) => n + c.minutes, 0);
    rows.push({ key: 'cardio', label: plan.cardio[0].kind === 'incline-walk' ? 'Walk' : 'Cardio', done: cardioDone ? mins : 0, total: mins, colour: 'var(--cut)', unit: 'min' });
  }

  // drawn in once on stage, after any cut has passed; from then on a change animates in place
  const on = useOnStage();
  const [drawn, setDrawn] = useState(() => !cutting() && on);
  useEffect(() => { if (drawn || !on) return; return afterCut(() => requestAnimationFrame(() => setDrawn(true))); }, [drawn, on]);

  // WHOOP's home dials: one thick arc per thing, its figure in the middle, its name in capitals underneath
  const size = 96, stroke = 9, rad = size / 2 - stroke / 2 - 1, c = 2 * Math.PI * rad;
  return (
    <section className="tr" aria-label={rows.map((r) => `${r.label} ${r.done} of ${r.total}`).join(', ')}>
      {rows.map((r, i) => {
        const v = r.total > 0 ? Math.min(1, r.done / r.total) : 0;
        return (
          <div key={r.key} className="tr-dial" aria-hidden="true">
            <div className="tr-dial-face">
              <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                <circle cx={size / 2} cy={size / 2} r={rad} fill="none" stroke="rgb(238 233 222 / 0.1)" strokeWidth={stroke} />
                <circle className="tr-arc" cx={size / 2} cy={size / 2} r={rad} fill="none" stroke={r.colour} strokeWidth={stroke} strokeLinecap="round"
                  strokeDasharray={c} strokeDashoffset={drawn ? c * (1 - v) : c} transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  style={{ opacity: v > 0 ? 1 : 0, transitionDelay: drawn ? `${i * 120}ms` : '0ms' }} />
              </svg>
              <span className="tr-dial-in"><b key={r.done} className="tr-fig">{r.done}</b><small>/{r.total}</small></span>
            </div>
            <span className="tr-dial-label">{r.label}{r.unit ? ` · ${r.unit}` : ''}</span>
          </div>
        );
      })}
    </section>
  );
}
