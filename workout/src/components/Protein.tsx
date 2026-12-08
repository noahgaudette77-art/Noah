// The day's protein as a row of the day plate (src/components/DayView.tsx), beside Habits: the ring and the day's total
// on the row; opened, four meals to type grams into and a total line that adds them up. Stored under `protein` by
// date and meal (src/logic/storage.ts); an emptied meal is removed, nothing else is touched.
import { useEffect, useState } from 'react';
import { HABITS } from '../data/program';
import { MEALS, type Meal, type ProteinDay, proteinTotal } from '../data/types';
import { setState, useStore } from '../logic/store';
import { afterCut, cutting, useOnStage } from '../motion/route';
import { PlateRow } from './DayView';
import { Ring } from './ui';
import '../screens/today.css';

/** The plan's daily protein in grams, read from the Protein habit's target ("195 g"). */
const GOAL = Number(/\d+/.exec(HABITS.find((h) => h.id === 'protein')?.target ?? '')?.[0] ?? 0) || 195;
const EMPTY: ProteinDay = {};

/** Grams typed into a meal: digits only, at most 999; empty clears the meal. */
function setMeal(date: string, meal: Meal, text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 3);
  setState((s) => {
    const day: ProteinDay = { ...(s.protein?.[date] ?? {}) };
    if (digits === '') delete day[meal]; else day[meal] = Number(digits);
    return { ...s, protein: { ...(s.protein ?? {}), [date]: day } };
  });
}

export function ProteinRow({ date, today, defaultOpen = false }: { date: string; today?: string; defaultOpen?: boolean }) {
  const past = !!today && date !== today;
  const on = useOnStage();
  const [ring, setRing] = useState(() => !cutting());
  useEffect(() => { if (ring || !on) return; return afterCut(() => setRing(true)); }, [ring, on]);
  const day = useStore((s) => s.protein?.[date] ?? EMPTY);
  const total = proteinTotal(day);
  const hit = total >= GOAL;
  const line = total > 0 ? `${total} of ${GOAL} g${past ? ' that day' : ''}` : `Goal ${GOAL} g`;
  return (
    <PlateRow title="Protein" defaultOpen={defaultOpen} line={line} lineClass={hit ? '!text-amber-core' : ''}
      trailing={ring ? <Ring value={Math.min(1, total / GOAL)} size={40} live={false} label={`${total} of ${GOAL} grams of protein`} /> : <i className="dp-ring-hold" aria-hidden="true" />}>
      <div className="pr-list">
        {MEALS.map((m) => (
          <label key={m.id} className="pr-meal">
            <span className="pr-name">{m.label}</span>
            <span className="pr-field">
              <input type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" autoComplete="off" placeholder="0"
                className="pr-input t-data" aria-label={`${m.label} protein in grams`}
                value={day[m.id] ?? ''} onChange={(e) => setMeal(date, m.id, e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <span className="pr-unit">g</span>
            </span>
          </label>
        ))}
        <div className="pr-total" aria-live="polite">
          <span className="pr-name">Total</span>
          <span className="pr-sum t-data"><b className={hit ? 'is-hit' : undefined}>{total}</b><span className="pr-unit">of {GOAL} g</span></span>
        </div>
      </div>
    </PlateRow>
  );
}
